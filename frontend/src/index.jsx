import palette from "../theme.json";
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';


const themeMeta = document.createElement("meta");
themeMeta.name = "theme-color";
themeMeta.content = palette.primary;
document.head.append(themeMeta);

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
