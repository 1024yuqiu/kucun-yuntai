# Kucun Yuntai · Inventory Cloud Desk

中文版见 [README.md](README.md)

> 中文简介：库存云台是一个纯浏览器运行的办公用品库存管理工具——导入现成的 Excel 台账，逐行校验、实时库存、低库存预警、出入库与补货建议都在本地完成，不需要服务器。界面为中文，下文为英文说明。

An office-supplies inventory platform that starts from the spreadsheet you already keep: import the Excel ledger, get row-level validation, live stock levels, low-stock alerts and a clear overview — no server, everything runs in the browser.

**Live demo**: https://kucun.lazysudo.cn

![Dashboard overview](assets/overview.webp)

## The problem

Office supplies are usually tracked in a shared spreadsheet that nobody fully trusts: duplicate SKUs, negative stock, items that ran out weeks ago and were never reordered. Kucun Yuntai takes that same ledger as the starting point — import it, let the tool flag what is wrong, and manage stock in one place from receiving to replenishment.

## Features

- **Excel import with row-level validation** — problematic rows are reported with the exact row and reason instead of failing the whole import
- **Inventory overview** — totals, categories and stock value at a glance
- **Low-stock alerts** — items at or below their safety threshold are surfaced for replenishment
- **In / out workflow** — receiving and issuing are recorded against the ledger, so levels stay consistent
- **Fully local** — data lives in the browser; the workbook is parsed and written client-side

## Repository contents

This repository contains the full source of the live site (plain HTML / CSS / JavaScript, no build step):

- `index.html` — landing page
- `app.html` — the inventory workbench
- `css/` — landing and app styles
- `js/` — app logic plus the client-side Excel reader/writer
- `assets/` — overview image

Open `index.html` in a browser, or serve the folder with any static file server.

## Tech stack

Vanilla HTML / CSS / JavaScript · client-side spreadsheet parsing and generation

## Disclaimer

Portfolio demo project. The brand and all sample data are fictional.

## Tests

Run `npm install && npm test` to execute the round-trip tests for the client-side Excel reader/writer (`js/xlsx-reader.js`, `js/xlsx-writer.js`).
