import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource-variable/sora';
import './styles.css';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import { NewsList, NewsPost } from './pages/News.jsx';
import Download from './pages/Download.jsx';
import Rules from './pages/Rules.jsx';
import NotFound from './pages/NotFound.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="hirek" element={<NewsList />} />
          <Route path="hirek/:id" element={<NewsPost />} />
          <Route path="letoltes" element={<Download />} />
          <Route path="szabalyzat" element={<Rules />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
