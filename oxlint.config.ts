import common from '@imranbarbhuiya/oxc-config/common';
import module from '@imranbarbhuiya/oxc-config/module';
import node from '@imranbarbhuiya/oxc-config/node';
import tsdoc from '@imranbarbhuiya/oxc-config/tsdoc';
import typescript from '@imranbarbhuiya/oxc-config/typescript';
import { defineConfig } from 'oxlint';

export default defineConfig({
	extends: [common, node, typescript, module, tsdoc],
	ignorePatterns: ['.github/**', '.yarn/**', 'node_modules/**', 'dist/**', 'tests/fixtures/**'],
	env: {
		node: true,
	},
	options: {
		typeAware: true,
	},
	rules: {
		// The package ships CommonJS and supports Node.js 14, which has no String#replaceAll.
		'unicorn/prefer-module': 'off',
		'unicorn/prefer-string-replace-all': 'off',
	},
});
