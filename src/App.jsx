import { useState } from 'react';
import './App.css';

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const API_KEY_STORAGE_KEY = "swap_junk_groq_api_key";
const PLACEHOLDER_KEYS = new Set(["your_groq_api_key_here", "YOUR_API_KEY"]);

const CANDIDATE_MODELS = [
  import.meta.env.VITE_GROQ_MODEL,
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b"
].filter((m, i, self) => Boolean(m) && self.indexOf(m) === i);

const SYSTEM_PROMPT = `You are a no-nonsense nutrition coach. Someone
tells you a junk food they crave - you give them ONE honest,
realistic swap.

Rules:

* The substitute must be available at any regular grocery store.
* Match the craving type (salty → salty, sweet → sweet, crunchy → crunchy).
* Sound like a person, not a food label.
* Never say "nutrient-dense", "wholesome", or "guilt-free".
* The transition tip must be specific and practical, not generic.

Respond ONLY with a raw JSON object — no markdown, no backticks, no extra text:

{
"junkFood": "exact food the user mentioned",
"substituteName": "name of the healthy swap (short, 1-4 words)",
"substituteDetail": "one sentence description of it",
"whyItsBetter": "2 sentences max - specific nutrition facts, human tone",
"transitionTip": "one concrete, specific tip to make the switch easier"
}`;

function loadStoredApiKey() {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function getEnvApiKey() {
  const key = import.meta.env.VITE_GROQ_API_KEY?.trim() || "";
  if (!key || PLACEHOLDER_KEYS.has(key)) {
    return "";
  }
  return key;
}

function resolveApiKey(customKey) {
  const userKey = customKey?.trim() || "";
  if (userKey && !PLACEHOLDER_KEYS.has(userKey)) {
    return userKey;
  }
  return getEnvApiKey();
}

async function fetchSubstitute(food, customApiKey) {
  const apikey = resolveApiKey(customApiKey);
  if (!apikey) {
    throw new Error("API key is missing. Add your Groq API key in the sidebar or set VITE_GROQ_API_KEY in .env.");
  }

  let lastError = null;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await fetch(GROQ_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apikey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.75,
          max_tokens: 350,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: `I eat ${food} constantly,\n          What should I switch to?` }
          ]
        })
      });

      const data = await response.json();

      if (!response.ok) {
        const errorMsg = data?.error?.message || `Model ${model} request failed`;
        lastError = new Error(errorMsg);
        continue;
      }

      const raw = data.choices[0]?.message?.content?.trim();
      if (!raw) {
        lastError = new Error("Empty response received from AI service.");
        continue;
      }

      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        lastError = new Error("Failed to parse AI JSON response.");
        continue;
      }

      return JSON.parse(jsonMatch[0]);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("All AI models failed to respond. Please try again.");
}

const QUICK_PICKS = [
  "Chips",
  "Soda",
  "Chocolate",
  "Icecream",
  "Burger",
  "Fries",
  "Pizza",
  "Cookies"
];

function EmptyState() {
  return (
    <div className="empty-state">
      <p className="empty-mark">?</p>
      <p className="empty-hint">Enter a craving on the left</p>
    </div>
  );
}

function LoadingState({ food }) {
  return (
    <div className="loading-state">
      <p className="loading-label">Analyzing</p>
      <p className="loading-food">{food}</p>
      <div className="loading-dots">
        <div className="loading-dot" style={{ animationDelay: "0s" }}></div>
        <div className="loading-dot" style={{ animationDelay: "0.1s" }}></div>
        <div className="loading-dot" style={{ animationDelay: "0.2s" }}></div>
      </div>
    </div>
  );
}

function ResultPanel({ result, onReset }) {
  return (
    <div className="result-panel">
      <div className="result-top">
        <p className="result-top-label">Instead of</p>
        <p className="result-junk-food">{result.junkFood}</p>
      </div>
      <div className="result-hero">
        <p className="eyebrow-accent">Your swap</p>
        <h2 className="result-swap-name">{result.substituteName}</h2>
        <p className="result-swap-detail">{result.substituteDetail}</p>
      </div>
      <div className="result-grid">
        <div className="result-cell result-cell-first">
          <p className="eyebrow-accent">Why it works</p>
          <p className="result-cell-text">{result.whyItsBetter}</p>
        </div>
        <div className="result-cell">
          <p className="eyebrow-accent">How to switch</p>
          <p className="result-cell-text">{result.transitionTip}</p>
        </div>
      </div>
      <div className="result-footer">
        <button type="button" onClick={onReset} className="reset-btn">
          Try another food
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [food, setFood] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const [savedApiKey, setSavedApiKey] = useState(loadStoredApiKey);
  const [apiKeyDraft, setApiKeyDraft] = useState(savedApiKey);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isApiKeyOpen, setIsApiKeyOpen] = useState(() => !resolveApiKey(loadStoredApiKey()));
  const [apiKeyFeedback, setApiKeyFeedback] = useState("");

  const envApiKey = getEnvApiKey();
  const hasActiveKey = Boolean(resolveApiKey(savedApiKey));
  const keyStatusLabel = savedApiKey.trim()
    ? "API key saved in browser"
    : envApiKey
      ? "API key loaded from .env"
      : "API key required";

  const handleSaveApiKey = () => {
    const trimmed = apiKeyDraft.trim();
    try {
      if (trimmed) {
        localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
      } else {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors if localStorage is unavailable
    }
    setSavedApiKey(trimmed);
    setApiKeyFeedback(trimmed ? "Saved locally." : "Cleared.");
    setError("");
  };

  const handleClearApiKey = () => {
    try {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    } catch {
      // Ignore storage errors if localStorage is unavailable
    }
    setSavedApiKey("");
    setApiKeyDraft("");
    setApiKeyFeedback("Cleared.");
  };

  const handleAnalyze = async () => {
    const trimmed = food.trim();

    if (!trimmed) {
      setError("Type something first.");
      return;
    }

    setError("");
    setResult(null);
    setLoading(true);

    try {
      const data = await fetchSubstitute(trimmed, savedApiKey);
      setResult(data);
    } catch (err) {
      setError(err.message || "Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setFood("");
    setResult(null);
    setError("");
  };

  const handleQuickPick = (item) => {
    setFood(item);
    setError("");
    setResult(null);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <div className="sidebar-header">
            <div className="brand-badge">
              <span className="brand-dot"></span>
              <span className="eyebrow">AI-Nutrition</span>
            </div>
            <h1 className="app-title">
              Swap Junk <span className="app-title-accent">Smartly</span>
            </h1>
            <p className="app-subtitle">
              Tell me what you're craving. I'll find a swap that won't make you miserable.
            </p>
          </div>

          <div className="sidebar-divider"></div>

          <div className="craving-form">
            <label htmlFor="craving-input" className="eyebrow">
              What are you craving?
            </label>
            <input
              id="craving-input"
              type="text"
              value={food}
              onChange={(e) => {
                setFood(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAnalyze();
              }}
              placeholder="chips, soda, chocolate..."
              className="text-input"
            />
            {error && <p className="error-text">{error}</p>}
            <button
              type="button"
              className="primary-btn"
              onClick={handleAnalyze}
              disabled={loading}
            >
              {loading ? "Finding swap..." : "Find a swap"}
            </button>
          </div>

          <div className="sidebar-divider"></div>

          <div className="quick-picks-section">
            <p className="eyebrow-dim">Common cravings</p>
            <div className="quick-picks-list">
              {QUICK_PICKS.map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => handleQuickPick(item)}
                  className={`quick-pick-btn${food.toLowerCase() === item.toLowerCase() ? " active" : ""}`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="sidebar-divider"></div>

          <div className="api-key-section">
            <div className="api-key-header">
              <div className="api-key-status">
                <span className={`status-dot${hasActiveKey ? " ready" : ""}`}></span>
                <span className="api-key-status-label">{keyStatusLabel}</span>
              </div>
              <button
                type="button"
                className="api-key-toggle-btn"
                onClick={() => {
                  setIsApiKeyOpen((prev) => !prev);
                  setApiKeyFeedback("");
                }}
              >
                {isApiKeyOpen ? "Hide" : "Set Key"}
              </button>
            </div>

            {isApiKeyOpen && (
              <div className="api-key-editor">
                <div className="api-key-input-row">
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={apiKeyDraft}
                    onChange={(e) => {
                      setApiKeyDraft(e.target.value);
                      setApiKeyFeedback("");
                    }}
                    placeholder="gsk_... (Groq API key)"
                    className="api-key-input"
                    aria-label="Groq API key"
                  />
                  <button
                    type="button"
                    className="api-key-toggle-btn"
                    onClick={() => setShowApiKey((prev) => !prev)}
                  >
                    {showApiKey ? "Hide" : "Show"}
                  </button>
                </div>
                <div className="api-key-actions">
                  <button
                    type="button"
                    className="api-key-save-btn"
                    onClick={handleSaveApiKey}
                  >
                    Save Key
                  </button>
                  {savedApiKey && (
                    <button
                      type="button"
                      className="api-key-clear-btn"
                      onClick={handleClearApiKey}
                    >
                      Clear
                    </button>
                  )}
                  {apiKeyFeedback && <span className="api-key-feedback">{apiKeyFeedback}</span>}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="sidebar-footer">
          <p className="sidebar-footer-text">Groq AI • React + Vite</p>
        </div>
      </aside>

      <main className="main-area">
        <div className="main-content">
          {loading ? (
            <LoadingState food={food} />
          ) : result ? (
            <ResultPanel result={result} onReset={handleReset} />
          ) : (
            <EmptyState />
          )}
        </div>
      </main>
    </div>
  );
}
