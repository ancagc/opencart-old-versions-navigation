import * as vscode from 'vscode';
import {
	ApplicationKind,
	classNameToControllerRouteCandidates,
	classNameToRouteCandidates,
	generateRouteCandidates,
	inferApplicationFromSourcePath,
	ParsedControllerRoute,
	propertyToSuffix,
	findMethodLineInText,
	scanInjectedControllerAssignments,
	scanInjectedInstanceAssignments,
	scanInjectedModelAssignments,
	scanLoadLanguageLiterals,
	scanLoadModelLiterals,
} from './phpDocument';

export interface ResolvedModel {
	route: string;
	files: vscode.Uri[];
}

export class OpencartModelResolver {
	private readonly classFileCache = new Map<string, vscode.Uri[]>();
	private readonly controllerClassFileCache = new Map<string, vscode.Uri[]>();
	private readonly controllerRouteCache = new Map<string, ParsedControllerRoute | undefined>();

	constructor(private readonly projectRoot: vscode.Uri) {}

	static async findProjectRoots(): Promise<vscode.Uri[]> {
		const roots: vscode.Uri[] = [];
		const extra = vscode.workspace
			.getConfiguration('opencartOldVersionsNav')
			.get<string[]>('projectRoots', []);

		const folders = vscode.workspace.workspaceFolders ?? [];
		for (const folder of folders) {
			const loader = vscode.Uri.joinPath(folder.uri, 'system/engine/loader.php');
			try {
				await vscode.workspace.fs.stat(loader);
				roots.push(folder.uri);
			} catch {
				// not an OpenCart root at workspace folder
			}

			for (const rel of extra) {
				const candidate = vscode.Uri.joinPath(folder.uri, rel);
				const candidateLoader = vscode.Uri.joinPath(candidate, 'system/engine/loader.php');
				try {
					await vscode.workspace.fs.stat(candidateLoader);
					if (!roots.some((r) => r.toString() === candidate.toString())) {
						roots.push(candidate);
					}
				} catch {
					// skip
				}
			}
		}
		return roots;
	}

	getPreferApplication(): ApplicationKind | 'auto' {
		return vscode.workspace
			.getConfiguration('opencartOldVersionsNav')
			.get<'auto' | ApplicationKind>('preferApplication', 'auto');
	}

	getPreferLanguage(): string | 'all' {
		return vscode.workspace
			.getConfiguration('opencartOldVersionsNav')
			.get<string>('preferLanguage', 'english');
	}

	languageFileUri(app: ApplicationKind, locale: string, route: string): vscode.Uri {
		return vscode.Uri.joinPath(this.projectRoot, app, 'language', locale, `${route}.php`);
	}

	modelFileUri(app: ApplicationKind, route: string): vscode.Uri {
		return vscode.Uri.joinPath(this.projectRoot, app, 'model', `${route}.php`);
	}

	controllerFileUri(app: ApplicationKind, fileRoute: string): vscode.Uri {
		return vscode.Uri.joinPath(this.projectRoot, app, 'controller', `${fileRoute}.php`);
	}

	async isDirectory(uri: vscode.Uri): Promise<boolean> {
		try {
			const stat = await vscode.workspace.fs.stat(uri);
			return stat.type === vscode.FileType.Directory;
		} catch {
			return false;
		}
	}

	async fileExists(uri: vscode.Uri): Promise<boolean> {
		try {
			await vscode.workspace.fs.stat(uri);
			return true;
		} catch {
			return false;
		}
	}

	async findExistingModelFiles(route: string): Promise<{ app: ApplicationKind; uri: vscode.Uri }[]> {
		const found: { app: ApplicationKind; uri: vscode.Uri }[] = [];
		for (const app of ['admin', 'catalog'] as ApplicationKind[]) {
			const uri = this.modelFileUri(app, route);
			if (await this.fileExists(uri)) {
				found.push({ app, uri });
			}
		}
		return found;
	}

	buildLoadModelMap(documentText: string): Map<string, string> {
		const map = new Map<string, string>();
		for (const lit of scanLoadModelLiterals(documentText)) {
			map.set(lit.property, lit.route);
		}
		return map;
	}

	async resolveRouteFromProperty(
		property: string,
		documentText: string,
		sourceFilePath: string
	): Promise<string | undefined> {
		const loadMap = this.buildLoadModelMap(documentText);
		if (loadMap.has(property)) {
			return loadMap.get(property);
		}

		const suffix = propertyToSuffix(property);
		if (!suffix) {
			return undefined;
		}

		const candidates = generateRouteCandidates(suffix);
		const existing: string[] = [];
		for (const route of candidates) {
			const files = await this.findExistingModelFiles(route);
			if (files.length > 0) {
				existing.push(route);
			}
		}

		if (existing.length === 1) {
			return existing[0];
		}

		if (existing.length > 1) {
			const prefer = this.resolvePreferredApp(sourceFilePath);
			if (prefer) {
				for (const route of existing) {
					const uri = this.modelFileUri(prefer, route);
					if (await this.fileExists(uri)) {
						return route;
					}
				}
			}
			return existing[0];
		}

		return undefined;
	}

	resolvePreferredApp(sourceFilePath: string): ApplicationKind | undefined {
		const setting = this.getPreferApplication();
		if (setting === 'admin' || setting === 'catalog') {
			return setting;
		}
		return inferApplicationFromSourcePath(sourceFilePath);
	}

	async resolveModelFiles(
		route: string,
		sourceFilePath: string
	): Promise<vscode.Uri[]> {
		const existing = await this.findExistingModelFiles(route);
		if (existing.length === 0) {
			return [];
		}
		if (existing.length === 1) {
			return [existing[0].uri];
		}

		const prefer = this.resolvePreferredApp(sourceFilePath);
		if (prefer) {
			const match = existing.find((e) => e.app === prefer);
			if (match) {
				return [match.uri];
			}
		}

		return existing.map((e) => e.uri);
	}

	async listModelsUnderPrefix(
		prefix: string,
		sourceFilePath: string
	): Promise<vscode.Uri[]> {
		const folderPrefix = prefix.endsWith('/') ? prefix : prefix + '/';
		const prefer = this.resolvePreferredApp(sourceFilePath);
		const apps: ApplicationKind[] = prefer ? [prefer] : ['admin', 'catalog'];
		const results: vscode.Uri[] = [];

		for (const app of apps) {
			const dir = vscode.Uri.joinPath(this.projectRoot, app, 'model', ...folderPrefix.split('/').filter(Boolean));
			try {
				const entries = await vscode.workspace.fs.readDirectory(dir);
				for (const [name, type] of entries) {
					if (type === vscode.FileType.File && name.endsWith('.php')) {
						const base = name.slice(0, -4);
						const route = folderPrefix + base;
						results.push(this.modelFileUri(app, route.replace(/\/$/, '')));
					}
				}
			} catch {
				// directory missing
			}
		}

		const unique = new Map<string, vscode.Uri>();
		for (const uri of results) {
			unique.set(uri.toString(), uri);
		}
		return [...unique.values()];
	}

	async fileContainsClass(uri: vscode.Uri, className: string): Promise<boolean> {
		const bytes = await vscode.workspace.fs.readFile(uri);
		const text = Buffer.from(bytes).toString('utf8');
		const re = new RegExp(`\\bclass\\s+${className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
		return re.test(text);
	}

	async findClassLine(uri: vscode.Uri, className?: string): Promise<number> {
		const bytes = await vscode.workspace.fs.readFile(uri);
		const text = Buffer.from(bytes).toString('utf8');
		const lines = text.split(/\r?\n/);
		const re = className
			? new RegExp(`\\bclass\\s+${className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
			: /^\s*class\s+Model[a-zA-Z0-9]+/;
		for (let i = 0; i < lines.length; i++) {
			if (re.test(lines[i])) {
				return i;
			}
		}
		return 0;
	}

	async resolveClassNameToFiles(
		className: string,
		sourceFilePath: string
	): Promise<vscode.Uri[]> {
		const cached = this.classFileCache.get(className);
		if (cached) {
			return cached;
		}

		const prefer = this.resolvePreferredApp(sourceFilePath);
		const verified: { app: ApplicationKind; uri: vscode.Uri }[] = [];

		for (const route of classNameToRouteCandidates(className)) {
			for (const entry of await this.findExistingModelFiles(route)) {
				if (await this.fileContainsClass(entry.uri, className)) {
					verified.push(entry);
				}
			}
		}

		if (verified.length > 0) {
			const uris = await this.pickPreferredFiles(verified, sourceFilePath);
			this.classFileCache.set(className, uris);
			return uris;
		}

		const apps: ApplicationKind[] = prefer ? [prefer] : ['admin', 'catalog'];
		const found: vscode.Uri[] = [];
		for (const app of apps) {
			const modelDir = vscode.Uri.joinPath(this.projectRoot, app, 'model');
			await this.searchClassInDirectory(modelDir, className, found);
		}

		const unique = [...new Map(found.map((u) => [u.toString(), u])).values()];
		this.classFileCache.set(className, unique);
		return unique;
	}

	private async pickPreferredFiles(
		entries: { app: ApplicationKind; uri: vscode.Uri }[],
		sourceFilePath: string
	): Promise<vscode.Uri[]> {
		if (entries.length === 1) {
			return [entries[0].uri];
		}
		const prefer = this.resolvePreferredApp(sourceFilePath);
		if (prefer) {
			const match = entries.find((e) => e.app === prefer);
			if (match) {
				return [match.uri];
			}
		}
		return entries.map((e) => e.uri);
	}

	private async searchClassInDirectory(
		dir: vscode.Uri,
		className: string,
		found: vscode.Uri[]
	): Promise<void> {
		let entries: [string, vscode.FileType][];
		try {
			entries = await vscode.workspace.fs.readDirectory(dir);
		} catch {
			return;
		}

		for (const [name, type] of entries) {
			const child = vscode.Uri.joinPath(dir, name);
			if (type === vscode.FileType.Directory) {
				await this.searchClassInDirectory(child, className, found);
			} else if (type === vscode.FileType.File && name.endsWith('.php')) {
				if (await this.fileContainsClass(child, className)) {
					found.push(child);
				}
			}
		}
	}

	async resolveInjectedPropertyDefinition(
		property: string,
		method: string | undefined,
		documentText: string,
		sourceFilePath: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const assignments = scanInjectedModelAssignments(documentText);
		const className = assignments.get(property);
		if (!className) {
			return undefined;
		}

		const files = await this.resolveClassNameToFiles(className, sourceFilePath);
		if (files.length === 0) {
			return undefined;
		}

		const locations: vscode.Location[] = [];
		for (const file of files) {
			if (method) {
				const line = await this.findMethodLine(file, method);
				if (line !== undefined) {
					locations.push(this.toLocation(file, line));
				}
			} else {
				const line = await this.findClassLine(file, className);
				locations.push(this.toLocation(file, line));
			}
		}

		if (locations.length === 0) {
			return undefined;
		}
		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}

	async findMethodLine(uri: vscode.Uri, methodName: string): Promise<number | undefined> {
		const bytes = await vscode.workspace.fs.readFile(uri);
		const text = Buffer.from(bytes).toString('utf8');
		const re = new RegExp(`\\bfunction\\s+${methodName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`);
		const lines = text.split(/\r?\n/);
		for (let i = 0; i < lines.length; i++) {
			if (re.test(lines[i])) {
				return i;
			}
		}
		return undefined;
	}

	toLocation(uri: vscode.Uri, line: number): vscode.Location {
		return new vscode.Location(uri, new vscode.Position(line, 0));
	}

	async resolvePropertyDefinition(
		property: string,
		method: string | undefined,
		documentText: string,
		sourceFilePath: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const route = await this.resolveRouteFromProperty(property, documentText, sourceFilePath);
		if (!route) {
			return undefined;
		}

		const files = await this.resolveModelFiles(route, sourceFilePath);
		if (files.length === 0) {
			return undefined;
		}

		const locations: vscode.Location[] = [];
		for (const file of files) {
			if (method) {
				const line = await this.findMethodLine(file, method);
				if (line !== undefined) {
					locations.push(this.toLocation(file, line));
				}
			} else {
				const line = await this.findClassLine(file);
				locations.push(this.toLocation(file, line));
			}
		}

		if (locations.length === 0) {
			return undefined;
		}
		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}

	async resolveRouteDefinition(
		route: string,
		sourceFilePath: string,
		method?: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const files = await this.resolveModelFiles(route, sourceFilePath);
		if (files.length === 0) {
			return undefined;
		}

		const locations: vscode.Location[] = [];
		for (const file of files) {
			if (method) {
				const line = await this.findMethodLine(file, method);
				if (line !== undefined) {
					locations.push(this.toLocation(file, line));
				}
			} else {
				const line = await this.findClassLine(file);
				locations.push(this.toLocation(file, line));
			}
		}

		if (locations.length === 0) {
			return undefined;
		}
		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}

	async resolveConcatPrefixDefinitions(
		prefix: string,
		sourceFilePath: string
	): Promise<vscode.Location[] | undefined> {
		const uris = await this.listModelsUnderPrefix(prefix, sourceFilePath);
		if (uris.length === 0) {
			return undefined;
		}

		const locations: vscode.Location[] = [];
		for (const uri of uris) {
			const line = await this.findClassLine(uri);
			locations.push(this.toLocation(uri, line));
		}
		return locations;
	}

	async findExistingControllerFiles(
		fileRoute: string
	): Promise<{ app: ApplicationKind; uri: vscode.Uri }[]> {
		const found: { app: ApplicationKind; uri: vscode.Uri }[] = [];
		for (const app of ['admin', 'catalog'] as ApplicationKind[]) {
			const uri = this.controllerFileUri(app, fileRoute);
			if (await this.fileExists(uri)) {
				found.push({ app, uri });
			}
		}
		return found;
	}

	/** Mirrors OpenCart Action route resolution: route may include method segments after the controller file. */
	async parseControllerRoute(
		route: string,
		sourceFilePath: string
	): Promise<ParsedControllerRoute | undefined> {
		const cacheKey = `${route}|${sourceFilePath}`;
		if (this.controllerRouteCache.has(cacheKey)) {
			return this.controllerRouteCache.get(cacheKey);
		}

		const parts = route.replace(/\.\.\//g, '').split('/').filter(Boolean);
		if (parts.length === 0) {
			this.controllerRouteCache.set(cacheKey, undefined);
			return undefined;
		}

		const prefer = this.resolvePreferredApp(sourceFilePath);
		const apps: ApplicationKind[] = prefer ? [prefer, prefer === 'admin' ? 'catalog' : 'admin'] : ['admin', 'catalog'];

		for (const app of apps) {
			for (let i = 0; i < parts.length; i++) {
				const segmentPath = parts.slice(0, i + 1).join('/');
				const fileUri = this.controllerFileUri(app, segmentPath);
				if (await this.fileExists(fileUri)) {
					const methodParts = parts.slice(i + 1);
					const parsed: ParsedControllerRoute = {
						fileRoute: segmentPath,
						method: methodParts[0] || 'index',
					};
					this.controllerRouteCache.set(cacheKey, parsed);
					return parsed;
				}
				const dirUri = vscode.Uri.joinPath(this.projectRoot, app, 'controller', segmentPath);
				if (!(await this.isDirectory(dirUri))) {
					break;
				}
			}
		}

		this.controllerRouteCache.set(cacheKey, undefined);
		return undefined;
	}

	async resolveControllerRouteDefinition(
		route: string,
		sourceFilePath: string,
		methodOverride?: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const parsed = await this.parseControllerRoute(route, sourceFilePath);
		if (!parsed) {
			return undefined;
		}

		const method = methodOverride ?? parsed.method;
		const existing = await this.findExistingControllerFiles(parsed.fileRoute);
		if (existing.length === 0) {
			return undefined;
		}

		const files = await this.pickPreferredFiles(existing, sourceFilePath);
		const locations: vscode.Location[] = [];

		for (const file of files) {
			const line = await this.findMethodLine(file, method);
			if (line !== undefined) {
				locations.push(this.toLocation(file, line));
			} else if (!methodOverride) {
				const classLine = await this.findClassLine(file);
				locations.push(this.toLocation(file, classLine));
			}
		}

		if (locations.length === 0) {
			return undefined;
		}
		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}

	async resolveClassNameToControllerFiles(
		className: string,
		sourceFilePath: string
	): Promise<vscode.Uri[]> {
		const cached = this.controllerClassFileCache.get(className);
		if (cached) {
			return cached;
		}

		const prefer = this.resolvePreferredApp(sourceFilePath);
		const verified: { app: ApplicationKind; uri: vscode.Uri }[] = [];

		for (const fileRoute of classNameToControllerRouteCandidates(className)) {
			for (const entry of await this.findExistingControllerFiles(fileRoute)) {
				if (await this.fileContainsClass(entry.uri, className)) {
					verified.push(entry);
				}
			}
		}

		if (verified.length > 0) {
			const uris = await this.pickPreferredFiles(verified, sourceFilePath);
			this.controllerClassFileCache.set(className, uris);
			return uris;
		}

		const apps: ApplicationKind[] = prefer ? [prefer] : ['admin', 'catalog'];
		const found: vscode.Uri[] = [];
		for (const app of apps) {
			const controllerDir = vscode.Uri.joinPath(this.projectRoot, app, 'controller');
			await this.searchClassInDirectory(controllerDir, className, found);
		}

		const unique = [...new Map(found.map((u) => [u.toString(), u])).values()];
		this.controllerClassFileCache.set(className, unique);
		return unique;
	}

	async resolveInjectedControllerDefinition(
		propertyOrVar: string,
		method: string | undefined,
		documentText: string,
		sourceFilePath: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const assignments = scanInjectedControllerAssignments(documentText);
		const className = assignments.get(propertyOrVar);
		if (!className) {
			return undefined;
		}

		const files = await this.resolveClassNameToControllerFiles(className, sourceFilePath);
		if (files.length === 0) {
			return undefined;
		}

		const locations: vscode.Location[] = [];
		for (const file of files) {
			if (method) {
				const line = await this.findMethodLine(file, method);
				if (line !== undefined) {
					locations.push(this.toLocation(file, line));
				}
			} else {
				const line = await this.findClassLine(file, className);
				locations.push(this.toLocation(file, line));
			}
		}

		if (locations.length === 0) {
			return undefined;
		}
		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}

	resolveSameFileControllerMethod(
		document: vscode.TextDocument,
		method: string
	): vscode.Location | undefined {
		const line = findMethodLineInText(document.getText(), method);
		if (line === undefined) {
			return undefined;
		}
		return this.toLocation(document.uri, line);
	}

	async listLanguageLocales(app: ApplicationKind): Promise<string[]> {
		const langDir = vscode.Uri.joinPath(this.projectRoot, app, 'language');
		try {
			const entries = await vscode.workspace.fs.readDirectory(langDir);
			return entries
				.filter(([, type]) => type === vscode.FileType.Directory)
				.map(([name]) => name);
		} catch {
			return [];
		}
	}

	async findExistingLanguageFiles(
		route: string,
		sourceFilePath: string
	): Promise<{ app: ApplicationKind; locale: string; uri: vscode.Uri }[]> {
		const prefer = this.resolvePreferredApp(sourceFilePath);
		const preferLang = this.getPreferLanguage();
		const apps: ApplicationKind[] = prefer ? [prefer, prefer === 'admin' ? 'catalog' : 'admin'] : ['admin', 'catalog'];
		const found: { app: ApplicationKind; locale: string; uri: vscode.Uri }[] = [];

		for (const app of apps) {
			const locales = await this.listLanguageLocales(app);
			const orderedLocales =
				preferLang === 'all'
					? locales
					: [
							...locales.filter((l) => l === preferLang),
							...locales.filter((l) => l !== preferLang),
						];

			for (const locale of orderedLocales) {
				const uri = this.languageFileUri(app, locale, route);
				if (await this.fileExists(uri)) {
					found.push({ app, locale, uri });
				}
			}
		}

		return found;
	}

	async findLanguageKeyLine(uri: vscode.Uri, key: string): Promise<number | undefined> {
		const bytes = await vscode.workspace.fs.readFile(uri);
		const text = Buffer.from(bytes).toString('utf8');
		const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const re = new RegExp(`\\$_\\s*\\[\\s*['"]${escaped}['"]\\s*\\]`);
		const lines = text.split(/\r?\n/);
		for (let i = 0; i < lines.length; i++) {
			if (re.test(lines[i])) {
				return i;
			}
		}
		return undefined;
	}

	async resolveLanguageRouteDefinition(
		route: string,
		sourceFilePath: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const existing = await this.findExistingLanguageFiles(route, sourceFilePath);
		if (existing.length === 0) {
			return undefined;
		}

		const prefer = this.resolvePreferredApp(sourceFilePath);
		const preferLang = this.getPreferLanguage();
		let picked = existing;

		if (prefer && preferLang !== 'all') {
			const match = existing.find((e) => e.app === prefer && e.locale === preferLang);
			if (match) {
				picked = [match];
			} else if (prefer) {
				const appMatch = existing.find((e) => e.app === prefer);
				if (appMatch) {
					picked = [appMatch];
				}
			}
		} else if (prefer) {
			const appMatches = existing.filter((e) => e.app === prefer);
			if (appMatches.length > 0) {
				picked = appMatches;
			}
		}

		const locations: vscode.Location[] = [];
		for (const entry of picked) {
			locations.push(this.toLocation(entry.uri, 0));
		}

		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}

	libraryFileUri(route: string): vscode.Uri {
		return vscode.Uri.joinPath(this.projectRoot, 'system', 'library', `${route}.php`);
	}

	async findExistingLibraryFile(route: string): Promise<vscode.Uri | undefined> {
		const uri = this.libraryFileUri(route);
		if (await this.fileExists(uri)) {
			return uri;
		}
		return undefined;
	}

	async resolveLibraryRouteDefinition(
		route: string
	): Promise<vscode.Location | undefined> {
		const uri = await this.findExistingLibraryFile(route);
		if (!uri) {
			return undefined;
		}

		const bytes = await vscode.workspace.fs.readFile(uri);
		const text = Buffer.from(bytes).toString('utf8');
		const classMatch = text.match(/\bclass\s+([A-Za-z0-9_]+)/);
		if (classMatch) {
			const line = await this.findClassLine(uri, classMatch[1]);
			return this.toLocation(uri, line);
		}
		return this.toLocation(uri, 0);
	}

	async resolveClassNameToLibraryFiles(className: string): Promise<vscode.Uri[]> {
		const cached = this.classFileCache.get(`lib:${className}`);
		if (cached) {
			return cached;
		}

		const libraryDir = vscode.Uri.joinPath(this.projectRoot, 'system', 'library');
		const found: vscode.Uri[] = [];
		await this.searchClassInDirectory(libraryDir, className, found);

		const unique = [...new Map(found.map((u) => [u.toString(), u])).values()];
		this.classFileCache.set(`lib:${className}`, unique);
		return unique;
	}

	async resolveClassDefinition(
		className: string,
		method: string | undefined,
		sourceFilePath: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		if (className.startsWith('Model')) {
			const files = await this.resolveClassNameToFiles(className, sourceFilePath);
			return this.locationsForClassFiles(files, className, method);
		}
		if (className.startsWith('Controller')) {
			const files = await this.resolveClassNameToControllerFiles(className, sourceFilePath);
			return this.locationsForClassFiles(files, className, method);
		}

		const libraryFiles = await this.resolveClassNameToLibraryFiles(className);
		return this.locationsForClassFiles(libraryFiles, className, method);
	}

	private async locationsForClassFiles(
		files: vscode.Uri[],
		className: string,
		method: string | undefined
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		if (files.length === 0) {
			return undefined;
		}

		const locations: vscode.Location[] = [];
		for (const file of files) {
			if (method) {
				const line = await this.findMethodLine(file, method);
				if (line !== undefined) {
					locations.push(this.toLocation(file, line));
				}
			} else {
				const line = await this.findClassLine(file, className);
				locations.push(this.toLocation(file, line));
			}
		}

		if (locations.length === 0) {
			return undefined;
		}
		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}

	async resolveInjectedInstanceDefinition(
		propertyOrVar: string,
		method: string | undefined,
		documentText: string,
		sourceFilePath: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const assignments = scanInjectedInstanceAssignments(documentText);
		const className = assignments.get(propertyOrVar);
		if (!className) {
			return undefined;
		}
		return this.resolveClassDefinition(className, method, sourceFilePath);
	}

	async resolveLanguageKeyDefinition(
		key: string,
		documentText: string,
		sourceFilePath: string
	): Promise<vscode.Location | vscode.Location[] | undefined> {
		const routes = scanLoadLanguageLiterals(documentText).map((l) => l.route);
		if (routes.length === 0) {
			return undefined;
		}

		const locations: vscode.Location[] = [];
		const seen = new Set<string>();

		for (const route of routes) {
			const files = await this.findExistingLanguageFiles(route, sourceFilePath);
			for (const entry of files) {
				const line = await this.findLanguageKeyLine(entry.uri, key);
				if (line !== undefined) {
					const id = `${entry.uri.toString()}:${line}`;
					if (!seen.has(id)) {
						seen.add(id);
						locations.push(this.toLocation(entry.uri, line));
					}
				}
			}
		}

		if (locations.length === 0) {
			return undefined;
		}
		if (locations.length === 1) {
			return locations[0];
		}
		return locations;
	}
}
