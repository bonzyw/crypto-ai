const fs = require('fs');
const html = fs.readFileSync('d:/ghy/index.html', 'utf8');
const js = fs.readFileSync('d:/ghy/app.js', 'utf8');

const idMatches = js.match(/getElementById\(['"]([^'"]+)['"]\)/g) || [];
const missingInHtml = new Set();
const foundInHtml = new Set();

idMatches.forEach(m => {
    const id = m.replace(/getElementById\(['"]([^'"]+)['"]\)/, '$1');
    if (html.includes(`id="${id}"`) || html.includes(`id='${id}'`)) {
        foundInHtml.add(id);
    } else {
        missingInHtml.add(id);
    }
});

console.log('FOUND IDs in index.html:', Array.from(foundInHtml).length);
console.log('MISSING IDs in index.html:', Array.from(missingInHtml));
