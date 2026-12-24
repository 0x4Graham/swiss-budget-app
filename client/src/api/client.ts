import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/** The server's explanation when it sent one, otherwise the transport error. */
export function apiErrorMessage(error: unknown): string {
  const { response, message } = error as { response?: { data?: { error?: { message?: string } } }; message?: string };
  return response?.data?.error?.message || message || 'An error occurred';
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error('API Error:', apiErrorMessage(error));
    return Promise.reject(error);
  },
);
