import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { FirebaseProvider } from './context/FirebaseContext.tsx';
import { cleanupLegacyStoreKeys } from './utils/legacyCleanup.ts';

cleanupLegacyStoreKeys();

function ensureGoogleVerificationMeta() {
  const tokens = [
    "5GqSO2-aQyNvE-SVyBVWLVZXIY0Uxw49MnxSLjcVEk4",
    "yzOFPE7cqR_V7omBDcicV3jIpunbLKItUputlkrkKJg",
  ];

  for (const token of tokens) {
    let meta = document.querySelector(`meta[name="google-site-verification"][content="${token}"]`);
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "google-site-verification");
      meta.setAttribute("content", token);
      document.head.appendChild(meta);
    }
  }
}

ensureGoogleVerificationMeta();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FirebaseProvider>
      <App />
    </FirebaseProvider>
  </StrictMode>,
);
