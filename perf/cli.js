#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { compare } from './index.js'

const { positionals: [game, ...names], values } = parseArgs({ allowPositionals: true, options: { scene: { type: 'string' }, scenes: { type: 'string' }, runs: { type: 'string', default: '3' }, profile: { type: 'boolean' } } })
if (!game) {
  console.error('Say which game, by its repo\'s name, such as parallax')
  process.exit(1)
}
await compare('.perf', game, names.length ? names : ['main'], { ...values, runs: +values.runs })
