import { initBrowserTelemetry } from './telemetry/otel';
import { initTensorFlowEngine } from './ml/tensorflowEngine';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

initBrowserTelemetry();
initTensorFlowEngine();
