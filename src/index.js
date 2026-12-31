import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

// Preserve the recovery destination before Supabase consumes the URL fragment.
if (new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery') {
  window.history.replaceState(null, '', '/member/reset' + window.location.search + window.location.hash);
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
