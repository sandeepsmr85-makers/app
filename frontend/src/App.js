import { useState, useEffect } from "react";
import "@/App.css";
import axios from "axios";
import { Loader2, Play, History, Sparkles, Terminal, Image as ImageIcon, Database, Clock, CheckCircle2, XCircle, AlertCircle } from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function App() {
  const [url, setUrl] = useState("");
  const [command, setCommand] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [activeTab, setActiveTab] = useState("automation");
  const [selectedHistory, setSelectedHistory] = useState(null);

  // Fetch history on load
  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = async () => {
    try {
      const response = await axios.get(`${API}/history?limit=20`);
      setHistory(response.data);
    } catch (error) {
      console.error("Error fetching history:", error);
    }
  };

  const handleAutomation = async (e) => {
    e.preventDefault();
    
    if (!url || !command) {
      alert("Please provide both URL and command");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const response = await axios.post(`${API}/automate`, {
        url: url,
        command: command
      });

      setResult(response.data);
      
      // Refresh history
      await fetchHistory();
    } catch (error) {
      console.error("Automation error:", error);
      setResult({
        status: "error",
        error_message: error.response?.data?.detail || error.message || "Unknown error occurred",
        logs: [`Error: ${error.message}`]
      });
    } finally {
      setLoading(false);
    }
  };

  const handleReplay = async (automationId) => {
    setLoading(true);
    setResult(null);
    setActiveTab("automation");

    try {
      const response = await axios.post(`${API}/replay/${automationId}`);
      setResult(response.data);
      
      // Refresh history
      await fetchHistory();
    } catch (error) {
      console.error("Replay error:", error);
      setResult({
        status: "error",
        error_message: error.response?.data?.detail || error.message,
        logs: [`Error: ${error.message}`]
      });
    } finally {
      setLoading(false);
    }
  };

  const viewHistoryDetails = async (automationId) => {
    try {
      const response = await axios.get(`${API}/automation/${automationId}`);
      setSelectedHistory(response.data);
      setResult(response.data);
      setActiveTab("automation");
    } catch (error) {
      console.error("Error fetching details:", error);
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case "success":
        return <CheckCircle2 className="w-5 h-5 text-green-500" />;
      case "error":
        return <XCircle className="w-5 h-5 text-red-500" />;
      default:
        return <AlertCircle className="w-5 h-5 text-yellow-500" />;
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <Sparkles className="w-10 h-10 text-purple-400" />
            <h1 className="text-5xl font-bold text-white">Web Automation Studio</h1>
          </div>
          <p className="text-gray-300 text-lg">Natural Language Browser Automation with Playwright</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-4 mb-6 justify-center">
          <button
            data-testid="automation-tab"
            onClick={() => setActiveTab("automation")}
            className={`px-6 py-3 rounded-lg font-semibold transition-all ${
              activeTab === "automation"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-500/50"
                : "bg-slate-800 text-gray-300 hover:bg-slate-700"
            }`}
          >
            <Play className="w-5 h-5 inline mr-2" />
            New Automation
          </button>
          <button
            data-testid="history-tab"
            onClick={() => setActiveTab("history")}
            className={`px-6 py-3 rounded-lg font-semibold transition-all ${
              activeTab === "history"
                ? "bg-purple-600 text-white shadow-lg shadow-purple-500/50"
                : "bg-slate-800 text-gray-300 hover:bg-slate-700"
            }`}
          >
            <History className="w-5 h-5 inline mr-2" />
            History
          </button>
        </div>

        {/* Main Content */}
        {activeTab === "automation" ? (
          <div className="max-w-6xl mx-auto">
            {/* Input Form */}
            <div className="bg-slate-800 rounded-xl shadow-2xl p-8 mb-6 border border-slate-700">
              <form onSubmit={handleAutomation} className="space-y-6">
                <div>
                  <label className="block text-gray-300 font-semibold mb-2">
                    Target URL
                  </label>
                  <input
                    data-testid="url-input"
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full px-4 py-3 bg-slate-700 text-white border border-slate-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-2">
                    What would you like to do?
                  </label>
                  <textarea
                    data-testid="command-input"
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                    placeholder="e.g., Click the login button and take a screenshot&#10;e.g., Extract all product names from the page&#10;e.g., Fill the search box with 'laptop' and submit"
                    className="w-full px-4 py-3 bg-slate-700 text-white border border-slate-600 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent outline-none resize-none"
                    rows="4"
                    required
                  />
                </div>

                <button
                  data-testid="execute-button"
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white py-4 rounded-lg font-bold text-lg hover:from-purple-700 hover:to-pink-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-purple-500/50 flex items-center justify-center gap-3"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-6 h-6 animate-spin" />
                      Executing Automation...
                    </>
                  ) : (
                    <>
                      <Play className="w-6 h-6" />
                      Execute Automation
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Results */}
            {result && (
              <div className="bg-slate-800 rounded-xl shadow-2xl p-8 border border-slate-700 space-y-6">
                {/* Status */}
                <div className="flex items-center gap-3 pb-4 border-b border-slate-700">
                  {getStatusIcon(result.status)}
                  <h2 className="text-2xl font-bold text-white">
                    {result.status === "success" ? "Automation Successful" : "Automation Failed"}
                  </h2>
                </div>

                {/* Screenshot */}
                {result.screenshot && (
                  <div data-testid="screenshot-section">
                    <div className="flex items-center gap-2 mb-3">
                      <ImageIcon className="w-5 h-5 text-purple-400" />
                      <h3 className="text-xl font-semibold text-white">Screenshot</h3>
                    </div>
                    <div className="bg-slate-900 p-4 rounded-lg border border-slate-700">
                      <img
                        src={`data:image/png;base64,${result.screenshot}`}
                        alt="Automation screenshot"
                        className="w-full rounded-lg shadow-lg"
                      />
                    </div>
                  </div>
                )}

                {/* Extracted Data */}
                {result.extracted_data && Object.keys(result.extracted_data).length > 0 && (
                  <div data-testid="extracted-data-section">
                    <div className="flex items-center gap-2 mb-3">
                      <Database className="w-5 h-5 text-green-400" />
                      <h3 className="text-xl font-semibold text-white">Extracted Data</h3>
                    </div>
                    <div className="bg-slate-900 p-4 rounded-lg border border-slate-700">
                      <pre className="text-green-400 font-mono text-sm overflow-x-auto">
                        {JSON.stringify(result.extracted_data, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Generated Code */}
                {result.generated_code && (
                  <div data-testid="generated-code-section">
                    <div className="flex items-center gap-2 mb-3">
                      <Sparkles className="w-5 h-5 text-yellow-400" />
                      <h3 className="text-xl font-semibold text-white">Generated Code</h3>
                    </div>
                    <div className="bg-slate-900 p-4 rounded-lg border border-slate-700">
                      <pre className="text-yellow-400 font-mono text-sm overflow-x-auto">
                        {result.generated_code}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Logs */}
                {result.logs && result.logs.length > 0 && (
                  <div data-testid="logs-section">
                    <div className="flex items-center gap-2 mb-3">
                      <Terminal className="w-5 h-5 text-blue-400" />
                      <h3 className="text-xl font-semibold text-white">Execution Logs</h3>
                    </div>
                    <div className="bg-slate-900 p-4 rounded-lg border border-slate-700 max-h-64 overflow-y-auto">
                      {result.logs.map((log, idx) => (
                        <div key={idx} className="text-gray-300 font-mono text-sm py-1">
                          {log}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Error Message */}
                {result.error_message && (
                  <div data-testid="error-message-section" className="bg-red-900/30 border border-red-700 rounded-lg p-4">
                    <p className="text-red-400 font-semibold">Error: {result.error_message}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-6xl mx-auto">
            <div className="bg-slate-800 rounded-xl shadow-2xl p-8 border border-slate-700">
              <h2 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
                <Clock className="w-7 h-7 text-purple-400" />
                Automation History
              </h2>

              {history.length === 0 ? (
                <div className="text-center py-12">
                  <History className="w-16 h-16 text-gray-600 mx-auto mb-4" />
                  <p className="text-gray-400 text-lg">No automation history yet</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      data-testid={`history-item-${item.id}`}
                      className="bg-slate-700 rounded-lg p-4 border border-slate-600 hover:border-purple-500 transition-all"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            {getStatusIcon(item.status)}
                            <span className="text-white font-semibold truncate">
                              {item.command}
                            </span>
                          </div>
                          <div className="text-gray-400 text-sm mb-2">
                            <span className="text-purple-400">URL:</span> {item.url}
                          </div>
                          <div className="text-gray-500 text-xs">
                            {new Date(item.timestamp).toLocaleString()}
                          </div>
                        </div>
                        
                        <div className="flex gap-2 ml-4">
                          <button
                            onClick={() => viewHistoryDetails(item.id)}
                            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-all text-sm font-semibold"
                            data-testid={`view-details-${item.id}`}
                          >
                            View Details
                          </button>
                          <button
                            onClick={() => handleReplay(item.id)}
                            disabled={loading}
                            className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-all text-sm font-semibold"
                            data-testid={`replay-${item.id}`}
                          >
                            Replay
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
