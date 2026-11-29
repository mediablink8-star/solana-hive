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
  const pascalName = toPascalCase(page);
  const clientFile = path.join(pageDir, `${pascalName}Client.tsx`);
  
  // Read the original page
  const originalContent = fs.readFileSync(pageFile, 'utf-8');
  
  // Create server wrapper
  const serverWrapper = `// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import ${pascalName}Client from './${pascalName}Client';

export default function ${pascalName}Page() {
  return <${pascalName}Client />;
}
`;
  
  // Create client component
  const clientComponent = originalContent.replace(
    /^'use client';\n\n/,
    `'use client';\n\n`
  ).replace(
    /^export default function (\w+)Page\(\) \{/,
    `export default function ${pascalName}Client() {`
  );
  
  fs.writeFileSync(pageFile, serverWrapper);
  fs.writeFileSync(clientFile, clientComponent);
  
  console.log(`Converted ${page} -> ${pascalName}Client`);
}

console.log('All pages converted!');