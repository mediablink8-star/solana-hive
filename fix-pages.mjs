import fs from 'fs';
import path from 'path';

const pagesDir = 'src/app/(dashboard)';
const pages = [
  'live-chat',
  'open-positions',
  'portfolio-analytics',
  'risk-management',
  'settings',
  'token-scanner',
  'trade-history',
  'validation-progress',
  'wallet'
];

function toPascalCase(str) {
  return str.split('-').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join('');
}

for (const page of pages) {
  const pageDir = path.join(pagesDir, page);
  const pageFile = path.join(pageDir, 'page.tsx');
  const wrongClientFile = path.join(pageDir, `${page.split('-').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join('-')}Client.tsx`);
  const pascalName = toPascalCase(page);
  const correctClientFile = path.join(pageDir, `${pascalName}Client.tsx`);
  
  // Fix page.tsx import
  let pageContent = fs.readFileSync(pageFile, 'utf-8');
  pageContent = pageContent.replace(
    /import (\w+)Client from '\.\/(\w+)Client';/,
    `import ${pascalName}Client from './${pascalName}Client';`
  );
  fs.writeFileSync(pageFile, pageContent);
  
  // Fix client file: rename and fix export
  if (fs.existsSync(wrongClientFile)) {
    let clientContent = fs.readFileSync(wrongClientFile, 'utf-8');
    // Fix the function name
    clientContent = clientContent.replace(
      /export default function (\w+)Page\(\) \{/,
      `export default function ${pascalName}Client() {`
    );
    // Write to correct filename
    fs.writeFileSync(correctClientFile, clientContent);
    // Delete wrong file
    fs.unlinkSync(wrongClientFile);
    console.log(`Fixed ${page} -> ${pascalName}Client`);
  } else if (!fs.existsSync(correctClientFile)) {
    console.error(`Client file not found for ${page}!`);
  }
}

console.log('All pages fixed!');