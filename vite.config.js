import { definePlugin } from 'vite'
import react from '@vitejs/plugin-react'

export default {
  plugins: [react()],
  base: '/beita-sim/',   // ← must match your GitHub repo name exactly
}
