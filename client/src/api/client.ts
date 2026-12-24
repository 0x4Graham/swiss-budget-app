import axios from 'axios';

// Allow the server up to 5s for discovery and 90s for generation before it falls back.
export const AI_TIMEOUT_MS = 100_000;

export const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.error?.message || error.message || 'An error occurred';
    console.error('API Error:', message);
    return Promise.reject(error);
  },
);
