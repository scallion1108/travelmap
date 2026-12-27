import {defineConfig} from '@playwright/test';
import base from './playwright.config';
const url='http://127.0.0.1:5189';
export default defineConfig({
  ...base,
  testDir:'./tests/account',
  use:{...base.use,baseURL:url},
  webServer:{
    command:'npm run dev --workspace @travelmap/web -- --port 5189',
    url,reuseExistingServer:false,timeout:60000,
    env:{VITE_PUBLIC_AUTH_EMAILS:'false',VITE_SUPABASE_URL:'https://travelmap-auth.test',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture_only'},
  },
});
