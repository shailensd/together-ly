import React, { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/700.css'
import './index.css'
import App from './App.jsx'
import { ClerkProvider } from '@clerk/clerk-react'
import { dark } from '@clerk/themes'
import { Toaster } from 'react-hot-toast'
import AuthProvider from '../providers/AuthProvider.jsx'
import * as Sentry from "@sentry/react";

import {
  Routes,
  Route,
  BrowserRouter,
  useLocation,
  useNavigationType,
  createRoutesFromChildren,
  matchRoutes,
} from "react-router";


import {
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'


const queryClient = new QueryClient()

// Import your Publishable Key
const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY

if (!PUBLISHABLE_KEY) {
  throw new Error('Missing Publishable Key')
}


Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  // Without this Sentry labels everything "production", so local dev errors mix with real ones.
  // MODE is "development" under `vite` and "production" in a built deploy.
  environment: import.meta.env.MODE,
  integrations: [
    Sentry.reactRouterV7BrowserTracingIntegration({
      useEffect: React.useEffect,
      useLocation,
      useNavigationType,
      createRoutesFromChildren,
      matchRoutes,
    }),
  ],
  tracesSampleRate: 1.0,
});


createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      appearance={{
        baseTheme: dark,
        variables: {
          colorPrimary: '#35f08c',
          colorTextOnPrimaryBackground: '#04110a',
          colorBackground: '#0b100d',
          colorInputBackground: '#070a08',
          colorText: '#cfe8d6',
          colorTextSecondary: '#82a08c',
          colorDanger: '#ff6b7a',
          borderRadius: '2px',
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        },
      }}
    >
      <BrowserRouter>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <App />
          </AuthProvider>
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: '#0b100d',
                color: '#cfe8d6',
                border: '1px solid #2d4a37',
                borderRadius: '2px',
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: '12px',
              },
              success: { iconTheme: { primary: '#35f08c', secondary: '#04110a' } },
              error: { iconTheme: { primary: '#ff6b7a', secondary: '#04110a' } },
            }}
          />
        </QueryClientProvider>
      </BrowserRouter>
    </ClerkProvider>
  </StrictMode>,
)
