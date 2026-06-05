import * as vscode from 'vscode';
import { OpencartDefinitionProvider } from './definitionProvider';
import { OpencartModelResolver } from './opencartModelResolver';

let definitionProvider: vscode.Disposable | undefined;
let currentResolver: OpencartModelResolver | undefined;

async function refreshResolver(): Promise<void> {
	const roots = await OpencartModelResolver.findProjectRoots();
	currentResolver = roots.length > 0 ? new OpencartModelResolver(roots[0]) : undefined;
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
	await refreshResolver();

	const provider = new OpencartDefinitionProvider(() => currentResolver);
	definitionProvider = vscode.languages.registerDefinitionProvider(
		{ language: 'php', scheme: 'file' },
		provider
	);

	context.subscriptions.push(
		definitionProvider,
		vscode.workspace.onDidChangeWorkspaceFolders(refreshResolver),
		vscode.workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration('opencartOldVersionsNav')) {
				refreshResolver();
			}
		})
	);

	const status = currentResolver
		? 'OpenCart Old Versions Navigation active'
		: 'OpenCart Old Versions Navigation: no OpenCart root (system/engine/loader.php) in workspace';
	console.log(`[opencart-old-versions-navigation] ${status}`);
}

export function deactivate(): void {
	definitionProvider?.dispose();
	definitionProvider = undefined;
	currentResolver = undefined;
}
