import fs from 'fs';
import path from 'path';

const pagesDir = 'src/app/(dashboard)';
const pages = [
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
  const pascalName = toPascalCase(page);
  
  // Read the page
  let pageContent = fs.readFileSync(pageFile, 'utf-8');
  
  // Fix the import and usage
  pageContent = pageContent.replace(
    /import (\w+)Client from '\.\/(\w+)Client';/,
    `import ${pascalName}Client from './${pascalName}Client';`
  ).replace(
    /export default function (\w+)Page\(\) \{\s*return <(\w+)Client \/>;/,
    `export default function ${pascalName}Page() {\n  return <${pascalName}Client />;`
  );
  
  fs.writeFileSync(pageFile, pageContent);
  
  console.log(`Fixed ${page} -> ${pascalName}`);
}

console.log('All page imports fixed!');