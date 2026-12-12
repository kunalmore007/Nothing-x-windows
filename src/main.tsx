import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Ignore uncaught errors injected by third-party browser extensions (e.g. MetaMask)
window.addEventListener('unhandledrejection', (event) => {
  const stack = String((event.reason as {stack?: string})?.stack ?? '');
  const message = String((event.reason as {message?: string})?.message ?? event.reason ?? '');
  if (stack.includes('chrome-extension://') || message.includes('MetaMask')) {
    event.preventDefault();
  }
});

window.addEventListener('error', (event) => {
  if (
    event.filename?.startsWith('chrome-extension://') ||
    event.message?.includes('MetaMask')
  ) {
    event.preventDefault();
  }
});

createRoot(document.getElementById('root')!).render(<App />);
