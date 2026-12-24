import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'

await build({
  stdin: {contents: "export { AuthClient } from '@supabase/auth-js'", resolveDir: process.cwd()},
  bundle: true,
  format: 'esm',
  target: 'es2020',
  minify: true,
  outfile: '../supabase.js',
  banner: {js: '/*! @supabase/auth-js 2.121.0 | MIT | Copyright (c) 2020 Supabase | see LICENSE.txt */'}
})
const notices = ['@supabase/auth-js/LICENSE', 'tslib/CopyrightNotice.txt', 'tslib/LICENSE.txt']
writeFileSync('../LICENSE.txt', notices.map(file => readFileSync('node_modules/'+file,'utf8')
  .replace(/\r/g,'').replace(/ +$/gm,'').trim()).join('\n\n')+'\n')
