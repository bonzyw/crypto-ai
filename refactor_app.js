const fs = require('fs');
let code = fs.readFileSync('d:/ghy/app.js', 'utf8');

// Replace document.getElementById('xyz').addEventListener with document.getElementById('xyz')?.addEventListener
code = code.replace(/document\.getElementById\((['"][^'"]+['"])\)\.addEventListener/g, (match, idStr) => {
    return `document.getElementById(${idStr})?.addEventListener`;
});

// Also replace document.getElementById('xyz').scrollIntoView with optional chaining
code = code.replace(/document\.getElementById\((['"][^'"]+['"])\)\.scrollIntoView/g, (match, idStr) => {
    return `document.getElementById(${idStr})?.scrollIntoView`;
});

fs.writeFileSync('d:/ghy/app.js', code);
console.log('✓ Successfully added optional chaining ?. to all event listener bindings in app.js!');
