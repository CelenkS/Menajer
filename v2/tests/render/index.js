// `node --test tests/render/` resolves the directory to this file (Node 22 treats a directory argument as a module path,
// not as a folder to scan), so it forwards to the render test files; `npm run test:render` globs them instead.
import './render.test.mjs';
