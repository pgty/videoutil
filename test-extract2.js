const {previewExtract} = require('./src/main/file-cleaner.js');
const dir = 'D:\\fav\\now';

function fmt(b) {
  if (b < 1024) return b + 'B';
  if (b < 1048576) return (b / 1024).toFixed(1) + 'KB';
  return (b / 1048576).toFixed(1) + 'MB';
}

// TopN=1 + deleteRemaining
const r = previewExtract(dir, 'topN', {topN: 1}, {renameStrategy: 'parenthesis', deleteRemaining: true});
const ext = r.filter(f => !f.willDelete);
const del = r.filter(f => f.willDelete);
console.log('TopN=1 + deleteRemaining:');
console.log('  Extract: ' + ext.length + ' files');
console.log('  Delete: ' + del.length + ' files');
console.log('  Total in list: ' + r.length);
del.forEach((f, i) => {
  console.log('  [DEL ' + (i+1) + '] ' + f.folder + '/' + f.fileName + ' (' + fmt(f.size) + ')');
});
