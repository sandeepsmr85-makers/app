from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone
import asyncio
from playwright.async_api import async_playwright
import base64
import json
from emergentintegrations.llm.chat import LlmChat, UserMessage


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Get LLM API Key
EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY')

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class AutomationRequest(BaseModel):
    url: str
    command: str
    session_id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()))

class AutomationResult(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    url: str
    command: str
    status: str  # success, error, running
    generated_code: Optional[str] = None
    screenshot: Optional[str] = None  # base64 encoded
    logs: List[str] = []
    extracted_data: Optional[Dict[str, Any]] = None
    error_message: Optional[str] = None
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class AutomationHistory(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str
    session_id: str
    url: str
    command: str
    status: str
    screenshot: Optional[str] = None
    timestamp: datetime


# LLM Chat for generating Playwright code
async def generate_playwright_code(command: str, url: str) -> str:
    """Generate Playwright Python code from natural language command"""
    
    system_message = """You are an expert Playwright automation engineer. Convert natural language commands into executable Playwright Python code.

IMPORTANT RULES:
1. Generate ONLY the automation actions code, NOT the full script setup
2. Assume 'page' object is already available and navigated to the target URL
3. Use async/await syntax
4. DO NOT include: imports, async_playwright context, browser launch, page creation, or page.goto()
5. Always use try-except blocks for error handling
6. Use appropriate waits (page.wait_for_selector, page.wait_for_load_state)
7. For screenshots, use: await page.screenshot(path='/tmp/screenshot.png', full_page=False)
8. For data extraction, store results in a 'result' dictionary
9. Print progress messages for debugging
10. Use force=True for clicks if needed

EXAMPLES:

Command: "Click the login button"
Code:
try:
    print("Looking for login button...")
    await page.wait_for_selector('button:has-text("Login"), a:has-text("Login"), input[type="submit"]', timeout=10000)
    await page.click('button:has-text("Login"), a:has-text("Login")', force=True)
    print("Clicked login button successfully")
    await page.screenshot(path='/tmp/screenshot.png', full_page=False)
except Exception as e:
    print(f"Error clicking login: {str(e)}")
    raise

Command: "Extract all product names from the page"
Code:
result = {}
try:
    print("Extracting product names...")
    await page.wait_for_load_state('networkidle')
    products = await page.query_selector_all('.product-name, .product-title, h2.product, h3.product')
    product_names = []
    for product in products[:20]:  # Limit to 20
        text = await product.inner_text()
        product_names.append(text.strip())
    result['products'] = product_names
    result['count'] = len(product_names)
    print(f"Extracted {len(product_names)} products")
    await page.screenshot(path='/tmp/screenshot.png', full_page=False)
except Exception as e:
    print(f"Error extracting products: {str(e)}")
    result['error'] = str(e)

Command: "Fill the search box with 'laptop' and submit"
Code:
try:
    print("Looking for search box...")
    await page.wait_for_selector('input[type="search"], input[name*="search"], input[placeholder*="search"]', timeout=10000)
    await page.fill('input[type="search"], input[name*="search"]', 'laptop')
    print("Filled search box with 'laptop'")
    await page.press('input[type="search"], input[name*="search"]', 'Enter')
    print("Submitted search form")
    await page.wait_for_load_state('networkidle')
    await page.screenshot(path='/tmp/screenshot.png', full_page=False)
except Exception as e:
    print(f"Error with search: {str(e)}")
    raise

Now generate code for the user's command. Return ONLY the executable Python code without markdown formatting."""

    user_prompt = f"""Target URL: {url}
Command: {command}

Generate the Playwright automation code (actions only, no setup):"""

    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=str(uuid.uuid4()),
            system_message=system_message
        ).with_model("openai", "gpt-5.2")
        
        response = await chat.send_message(UserMessage(text=user_prompt))
        
        # Clean up the response - remove markdown code blocks if present
        code = response.strip()
        if code.startswith("```python"):
            code = code[9:]
        elif code.startswith("```"):
            code = code[3:]
        if code.endswith("```"):
            code = code[:-3]
        
        return code.strip()
    except Exception as e:
        raise Exception(f"Error generating code: {str(e)}")


# Execute Playwright automation
async def execute_playwright_automation(url: str, code: str) -> Dict[str, Any]:
    """Execute the generated Playwright code"""
    
    logs = []
    screenshot_b64 = None
    extracted_data = None
    
    try:
        async with async_playwright() as p:
            # Launch browser
            browser = await p.chromium.launch(headless=True)
            context = await browser.new_context(
                viewport={'width': 1920, 'height': 1080},
                user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            )
            page = await context.new_page()
            
            # Capture console logs
            page.on("console", lambda msg: logs.append(f"[{msg.type}] {msg.text}"))
            
            logs.append(f"Navigating to {url}...")
            await page.goto(url, wait_until='networkidle', timeout=30000)
            logs.append("Page loaded successfully")
            
            # Create result dictionary for data extraction
            result = {}
            
            # Execute the generated code
            logs.append("Executing automation code...")
            exec_globals = {
                'page': page,
                'result': result,
                'print': lambda x: logs.append(str(x))
            }
            
            # Execute the code
            exec(f"async def _automation_func():\n" + "\n".join(f"    {line}" for line in code.split("\n")), exec_globals)
            await exec_globals['_automation_func']()
            
            logs.append("Automation completed successfully")
            
            # Check if screenshot was taken, if not take one
            screenshot_path = Path('/tmp/screenshot.png')
            if not screenshot_path.exists():
                await page.screenshot(path='/tmp/screenshot.png', full_page=False)
            
            # Read screenshot and encode to base64
            if screenshot_path.exists():
                with open('/tmp/screenshot.png', 'rb') as f:
                    screenshot_b64 = base64.b64encode(f.read()).decode('utf-8')
                screenshot_path.unlink()  # Delete the file
            
            # Get extracted data if any
            if result:
                extracted_data = result
            
            await browser.close()
            
        return {
            'status': 'success',
            'logs': logs,
            'screenshot': screenshot_b64,
            'extracted_data': extracted_data
        }
        
    except Exception as e:
        logs.append(f"Error during execution: {str(e)}")
        return {
            'status': 'error',
            'logs': logs,
            'screenshot': screenshot_b64,
            'extracted_data': extracted_data,
            'error': str(e)
        }


# API Routes
@api_router.get("/")
async def root():
    return {"message": "Web Automation API is running"}


@api_router.post("/automate", response_model=AutomationResult)
async def create_automation(request: AutomationRequest):
    """Execute a web automation task"""
    
    automation_id = str(uuid.uuid4())
    logs = []
    
    try:
        logs.append(f"Processing automation request for: {request.url}")
        logs.append(f"Command: {request.command}")
        
        # Generate Playwright code using LLM
        logs.append("Generating automation code...")
        generated_code = await generate_playwright_code(request.command, request.url)
        logs.append("Code generated successfully")
        
        # Execute the automation
        logs.append("Starting browser automation...")
        execution_result = await execute_playwright_automation(request.url, generated_code)
        
        # Combine logs
        all_logs = logs + execution_result['logs']
        
        # Create result object
        result = AutomationResult(
            id=automation_id,
            session_id=request.session_id,
            url=request.url,
            command=request.command,
            status=execution_result['status'],
            generated_code=generated_code,
            screenshot=execution_result['screenshot'],
            logs=all_logs,
            extracted_data=execution_result.get('extracted_data'),
            error_message=execution_result.get('error')
        )
        
        # Save to database
        doc = result.model_dump()
        doc['timestamp'] = doc['timestamp'].isoformat()
        await db.automations.insert_one(doc)
        
        return result
        
    except Exception as e:
        logging.error(f"Automation error: {str(e)}")
        logs.append(f"Fatal error: {str(e)}")
        
        error_result = AutomationResult(
            id=automation_id,
            session_id=request.session_id,
            url=request.url,
            command=request.command,
            status='error',
            logs=logs,
            error_message=str(e)
        )
        
        # Save error to database
        doc = error_result.model_dump()
        doc['timestamp'] = doc['timestamp'].isoformat()
        await db.automations.insert_one(doc)
        
        return error_result


@api_router.get("/history", response_model=List[AutomationHistory])
async def get_automation_history(limit: int = 50):
    """Get automation history"""
    
    automations = await db.automations.find(
        {},
        {"_id": 0, "generated_code": 0, "logs": 0, "extracted_data": 0}
    ).sort("timestamp", -1).limit(limit).to_list(limit)
    
    # Convert ISO string timestamps back to datetime objects
    for automation in automations:
        if isinstance(automation['timestamp'], str):
            automation['timestamp'] = datetime.fromisoformat(automation['timestamp'])
    
    return automations


@api_router.get("/automation/{automation_id}", response_model=AutomationResult)
async def get_automation_details(automation_id: str):
    """Get details of a specific automation"""
    
    automation = await db.automations.find_one({"id": automation_id}, {"_id": 0})
    
    if not automation:
        raise HTTPException(status_code=404, detail="Automation not found")
    
    # Convert timestamp
    if isinstance(automation['timestamp'], str):
        automation['timestamp'] = datetime.fromisoformat(automation['timestamp'])
    
    return automation


@api_router.post("/replay/{automation_id}", response_model=AutomationResult)
async def replay_automation(automation_id: str):
    """Replay a previous automation"""
    
    # Get the original automation
    original = await db.automations.find_one({"id": automation_id}, {"_id": 0})
    
    if not original:
        raise HTTPException(status_code=404, detail="Automation not found")
    
    # Create new automation request
    request = AutomationRequest(
        url=original['url'],
        command=original['command'],
        session_id=original.get('session_id', str(uuid.uuid4()))
    )
    
    # Execute the automation
    return await create_automation(request)


# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
