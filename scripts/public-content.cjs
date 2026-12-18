const forbidden = [
  /AIza[\w-]{35}|gh[pousr]_[\w]{25,}|github_pat_[\w]{24,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /(?:drive|docs)\.google\.com\/|[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i,
  /(?:www\.googleapis\.com|api\.twitch\.tv|id\.twitch\.tv)\//i,
];
module.exports = contents => forbidden.some(pattern => pattern.test(contents));
