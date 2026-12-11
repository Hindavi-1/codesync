# client/

React + Vite + CodeMirror 6 + Yjs.

## Expected contents
| Path | Purpose |
|---|---|
| `src/main.jsx`, `src/App.jsx` | Bootstrap + routes |
| `src/api/` | REST client (fetch wrapper with JWT) |
| `src/context/` | React context (auth) |
| `src/pages/` | Route-level screens |
| `src/components/Editor/` | CodeMirror + Yjs binding |
| `src/components/Room/` | Room UI pieces (toolbar, presence, versions, output) |
| `src/hooks/` | Custom hooks (Yjs provider lifecycle) |
| `src/lib/` | Pure helpers: constants, colors, code runner |
| `src/styles/` | Global CSS |

## Run
```
cp .env.example .env
npm install
npm run dev     # http://localhost:5173
```
