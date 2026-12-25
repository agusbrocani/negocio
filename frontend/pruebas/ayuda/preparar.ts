import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { apiFalsa } from './api-falsa';

beforeEach(() => {
  apiFalsa.instalar();
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  apiFalsa.verificar();
});
