import fs from 'fs';
import path from 'path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function copyPdfjsCmaps(): Plugin {
  const srcDir = path.resolve(__dirname, 'node_modules/pdfjs-dist/cmaps');
  const distCmapsDir = path.resolve(__dirname, 'dist/pdfjs/cmaps');

  return {
    name: 'copy-pdfjs-cmaps',
    configureServer(server) {
      server.middlewares.use('/pdfjs/cmaps', (req, res, next) => {
        const cleanName = path.basename((req.url || '').split('?')[0]);
        if (!cleanName) return next();
        const target = path.join(srcDir, cleanName);
        if (fs.existsSync(target) && fs.statSync(target).isFile()) {
          res.setHeader('Content-Type', 'application/octet-stream');
          fs.createReadStream(target).pipe(res);
          return;
        }
        next();
      });
    },
    closeBundle() {
      if (!fs.existsSync(srcDir)) return;
      fs.mkdirSync(distCmapsDir, { recursive: true });
      for (const file of fs.readdirSync(srcDir)) {
        if (file.endsWith('.bcmap') || file === 'LICENSE') {
          fs.copyFileSync(path.join(srcDir, file), path.join(distCmapsDir, file));
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), copyPdfjsCmaps()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    include: ['wavedrom', 'onml'],
  },
  build: {
    commonjsOptions: {
      include: [/wavedrom/, /onml/, /node_modules/],
    },
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom', 'lucide-react'],
          wavedrom: ['wavedrom', 'onml'],
          pdfjs: ['pdfjs-dist'],
          'doc-libs': ['docx', 'docx-preview', 'jszip', 'html2canvas', 'pdf-lib'],
        },
      },
    },
  },
});
