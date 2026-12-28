#!/usr/bin/env node

/** The command-line host. It decides where data lives; the library does not. */
const [, , command] = process.argv;

switch (command) {
  case undefined:
  case "help":
  case "--help":
  case "-h":
    console.log("用法：kvalitet <check|label|rules>");
    break;
  default:
    console.error(`尚未实现：${command}`);
    process.exitCode = 1;
}
