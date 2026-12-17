#!/usr/bin/env node
import { Command } from 'commander';
import pageLoader from '../src/index.js';

const cli = new Command()
  .name('page-loader')
  .version('0.1.0')
  .description('Save an HTML page and its same-origin resources')
  .argument('<url>', 'URL of the source page')
  .option('-o, --output <dir>', 'existing directory for downloaded files', process.cwd())
  .action(async (url, opts) => {
    const result = await pageLoader(url, opts.output, ({ done, total, file }) => {
      console.error('[' + done + '/' + total + '] ' + file);
    });
    console.log("Page was downloaded as '" + result + "'");
  });

cli.parseAsync().catch(error => {
  const details = error.response ? 'HTTP ' + error.response.status : error.message;
  console.error('page-loader: ' + details);
  process.exitCode = 1;
});
