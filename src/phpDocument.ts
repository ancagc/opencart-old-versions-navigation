import * as vscode from 'vscode';

export type ApplicationKind = 'admin' | 'catalog';

export interface ModelAccessMatch {
	property: string;
	method?: string;
	start: number;
	end: number;
}

export interface InjectedModelAssignment {
	property: string;
	className: string;
}

export interface ThisMemberAccessMatch {
	property: string;
	method?: string;
	propertyStart: number;
	propertyEnd: number;
	methodStart?: number;
	methodEnd?: number;
}

export interface LoadModelLiteral {
	route: string;
	property: string;
	start: number;
	end: number;
}

export interface LoadModelConcat {
	prefix: string;
	propertyPrefix: string;
	start: number;
	end: number;
}

export interface LoadModelVariable {
	varName: string;
	start: number;
	end: number;
}

export interface LoadRouteLiteral {
	route: string;
	start: number;
	end: number;
}

export interface VarMemberAccessMatch {
	varName: string;
	method?: string;
	varStart: number;
	varEnd: number;
	methodStart?: number;
	methodEnd?: number;
}

export interface ParsedControllerRoute {
	fileRoute: string;
	method: string;
}

const MODEL_ACCESS_RE = /\$this->(model_[a-zA-Z0-9_]+)(?:->([a-zA-Z_][a-zA-Z0-9_]*))?/g;
const THIS_MEMBER_ACCESS_RE = /\$this->([a-zA-Z][a-zA-Z0-9]*)(?:->([a-zA-Z_][a-zA-Z0-9_]*))?/g;
const VAR_MEMBER_ACCESS_RE = /\$([a-zA-Z_][a-zA-Z0-9_]*)(?:->([a-zA-Z_][a-zA-Z0-9_]*))?/g;
const INJECTED_MODEL_ASSIGN_RE = /\$this->([a-zA-Z][a-zA-Z0-9]*)\s*=\s*new\s+(Model[a-zA-Z0-9]+)\s*\(/g;
const INJECTED_CONTROLLER_THIS_ASSIGN_RE =
	/\$this->([a-zA-Z][a-zA-Z0-9]*)\s*=\s*new\s+(Controller[a-zA-Z0-9]+)\s*\(/g;
const INJECTED_CONTROLLER_VAR_ASSIGN_RE =
	/\$([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*new\s+(Controller[a-zA-Z0-9]+)\s*\(/g;
const LOAD_MODEL_LITERAL_RE = /\$this->load->model\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const LOAD_CONTROLLER_LITERAL_RE = /\$this->load->controller\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const LOAD_LANGUAGE_LITERAL_RE = /\$this->load->language\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const LOAD_LANGUAGE_VAR_RE = /\$this->load->language\s*\(\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\)/g;
const LOAD_LIBRARY_LITERAL_RE = /\$this->load->library\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const LOAD_LIBRARY_VAR_RE = /\$this->load->library\s*\(\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\)/g;
const INJECTED_INSTANCE_THIS_RE = /\$this->([a-zA-Z][a-zA-Z0-9_]*)\s*=\s*new\s+([A-Z][a-zA-Z0-9_]*)\s*\(/g;
const INJECTED_INSTANCE_VAR_RE = /\$([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*new\s+([A-Z][a-zA-Z0-9_]*)\s*\(/g;
const NEW_INSTANCE_RE = /\bnew\s+([A-Z][a-zA-Z0-9_]*)\s*\(/g;
const LANGUAGE_GET_RE = /\$this->language->get\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const LOAD_MODEL_CONCAT_RE = /\$this->load->model\s*\(\s*['"]([^'"]+)['"]\s*\.\s*[^)]+\)/g;
const LOAD_MODEL_VAR_RE = /\$this->load->model\s*\(\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\)/g;
const ACTION_ROUTE_RE = /new\s+Action\s*\(\s*['"]([^'"]+)['"]/g;
const VAR_ASSIGN_RE = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*['"]([^'"]+)['"]/g;

export function routeToProperty(route: string): string {
	return 'model_' + route.replace(/\//g, '_');
}

export function propertyToSuffix(property: string): string | null {
	if (!property.startsWith('model_')) {
		return null;
	}
	return property.slice('model_'.length);
}

export function getWordRangeAtPosition(
	document: vscode.TextDocument,
	position: vscode.Position
): vscode.Range | undefined {
	const range = document.getWordRangeAtPosition(position, /[a-zA-Z0-9_'$.\/]+/);
	if (range) {
		return range;
	}
	return document.getWordRangeAtPosition(position);
}

export function offsetAt(document: vscode.TextDocument, position: vscode.Position): number {
	return document.offsetAt(position);
}

export function positionAt(document: vscode.TextDocument, offset: number): vscode.Position {
	return document.positionAt(offset);
}

export function getLineText(document: vscode.TextDocument, line: number): string {
	return document.lineAt(line).text;
}

export function isRegistryModelProperty(property: string): boolean {
	return property.startsWith('model_');
}

export function isInjectedModelProperty(property: string): boolean {
	return property.endsWith('Model') || /^model[A-Z]/.test(property);
}

export function isInjectedControllerProperty(property: string): boolean {
	return property.endsWith('Controller') || /^controller[A-Z]/i.test(property);
}

export function isControllerSourceFile(filePath: string): boolean {
	return /\/(admin|catalog)\/controller\//.test(filePath.replace(/\\/g, '/'));
}

export function isLoaderSubCallProperty(property: string, method: string | undefined): boolean {
	return (
		property === 'load' &&
		method !== undefined &&
		['model', 'controller', 'view', 'language', 'library'].includes(method)
	);
}

export function scanInjectedModelAssignments(text: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const match of text.matchAll(INJECTED_MODEL_ASSIGN_RE)) {
		map.set(match[1], match[2]);
	}
	return map;
}

/** $this->prop = new ClassName(...) and $var = new ClassName(...) */
export function scanInjectedInstanceAssignments(text: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const match of text.matchAll(INJECTED_INSTANCE_THIS_RE)) {
		map.set(match[1], match[2]);
	}
	for (const match of text.matchAll(INJECTED_INSTANCE_VAR_RE)) {
		if (match[1] !== 'this') {
			map.set(match[1], match[2]);
		}
	}
	return map;
}

export function scanInjectedControllerAssignments(text: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const match of text.matchAll(INJECTED_CONTROLLER_THIS_ASSIGN_RE)) {
		map.set(match[1], match[2]);
	}
	for (const match of text.matchAll(INJECTED_CONTROLLER_VAR_ASSIGN_RE)) {
		map.set(match[1], match[2]);
	}
	return map;
}

export function findThisMemberAccessAtOffset(
	text: string,
	offset: number
): ThisMemberAccessMatch | undefined {
	for (const match of text.matchAll(THIS_MEMBER_ACCESS_RE)) {
		const property = match[1];
		const method = match[2];
		const propertyStart = match.index! + '$this->'.length;
		const propertyEnd = propertyStart + property.length;

		if (method) {
			const methodStart = propertyEnd + 2;
			const methodEnd = methodStart + method.length;
			if (offset >= methodStart && offset <= methodEnd) {
				return {
					property,
					method,
					propertyStart,
					propertyEnd,
					methodStart,
					methodEnd,
				};
			}
		}

		if (offset >= propertyStart && offset <= propertyEnd) {
			return { property, propertyStart, propertyEnd };
		}
	}
	return undefined;
}

export function splitCamelCase(value: string): string[] {
	const parts = value.match(/[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])/g);
	return parts ?? [];
}

function classNameToPathCandidates(className: string, prefix: string): string[] {
	if (!className.startsWith(prefix) || className.length <= prefix.length + 1) {
		return [];
	}

	const segments = splitCamelCase(className.slice(prefix.length));
	if (segments.length < 2) {
		return [];
	}

	const candidates: string[] = [];
	for (let dirCount = 1; dirCount < segments.length; dirCount++) {
		const dirs = segments.slice(0, dirCount).map((s) => s.toLowerCase());
		const rest = segments.slice(dirCount);
		const fileSnake = rest
			.map((part) => part.charAt(0).toLowerCase() + part.slice(1))
			.join('_');
		candidates.push([...dirs, fileSnake].join('/'));
	}

	return [...new Set(candidates)];
}

/** ModelSaleCsCustomerGroup -> sale/cs_customer_group */
export function classNameToRouteCandidates(className: string): string[] {
	return classNameToPathCandidates(className, 'Model');
}

/** ControllerCommonHeader -> common/header */
export function classNameToControllerRouteCandidates(className: string): string[] {
	return classNameToPathCandidates(className, 'Controller');
}

export function findVarMemberAccessAtOffset(
	text: string,
	offset: number
): VarMemberAccessMatch | undefined {
	for (const match of text.matchAll(VAR_MEMBER_ACCESS_RE)) {
		const varName = match[1];
		if (varName === 'this') {
			continue;
		}
		const method = match[2];
		const varStart = match.index! + 1;
		const varEnd = varStart + varName.length;

		if (method) {
			const methodStart = varEnd + 2;
			const methodEnd = methodStart + method.length;
			if (offset >= methodStart && offset <= methodEnd) {
				return { varName, method, varStart, varEnd, methodStart, methodEnd };
			}
		}

		if (offset >= varStart && offset <= varEnd) {
			return { varName, varStart, varEnd };
		}
	}
	return undefined;
}

export function scanLoadLanguageLiterals(text: string): LoadRouteLiteral[] {
	const results: LoadRouteLiteral[] = [];
	for (const match of text.matchAll(LOAD_LANGUAGE_LITERAL_RE)) {
		const route = match[1];
		const start = match.index! + match[0].indexOf(route);
		const end = start + route.length;
		results.push({ route, start, end });
	}
	return results;
}

export function scanLoadLibraryLiterals(text: string): LoadRouteLiteral[] {
	const results: LoadRouteLiteral[] = [];
	for (const match of text.matchAll(LOAD_LIBRARY_LITERAL_RE)) {
		const route = match[1];
		const start = match.index! + match[0].indexOf(route);
		const end = start + route.length;
		results.push({ route, start, end });
	}
	return results;
}

export function findLoadLibraryLiteralAtOffset(
	text: string,
	offset: number
): LoadRouteLiteral | undefined {
	for (const lit of scanLoadLibraryLiterals(text)) {
		if (offset >= lit.start && offset <= lit.end) {
			return lit;
		}
	}
	return undefined;
}

export function findLoadLibraryVariableAtOffset(
	text: string,
	offset: number
): LoadModelVariable | undefined {
	for (const match of text.matchAll(LOAD_LIBRARY_VAR_RE)) {
		const varName = match[1];
		const start = match.index! + match[0].indexOf(varName);
		const end = start + varName.length;
		if (offset >= start && offset <= end) {
			return { varName, start, end };
		}
	}
	return undefined;
}

export function findNewInstanceClassAtOffset(
	text: string,
	offset: number
): { className: string; start: number; end: number } | undefined {
	for (const match of text.matchAll(NEW_INSTANCE_RE)) {
		const className = match[1];
		const start = match.index! + match[0].indexOf(className);
		const end = start + className.length;
		if (offset >= start && offset <= end) {
			return { className, start, end };
		}
	}
	return undefined;
}

export function findLoadLanguageLiteralAtOffset(
	text: string,
	offset: number
): LoadRouteLiteral | undefined {
	for (const lit of scanLoadLanguageLiterals(text)) {
		if (offset >= lit.start && offset <= lit.end) {
			return lit;
		}
	}
	return undefined;
}

export function findLoadLanguageVariableAtOffset(
	text: string,
	offset: number
): LoadModelVariable | undefined {
	for (const match of text.matchAll(LOAD_LANGUAGE_VAR_RE)) {
		const varName = match[1];
		const start = match.index! + match[0].indexOf(varName);
		const end = start + varName.length;
		if (offset >= start && offset <= end) {
			return { varName, start, end };
		}
	}
	return undefined;
}

export interface LanguageKeyAccess {
	key: string;
	start: number;
	end: number;
}

export function findLanguageGetAtOffset(text: string, offset: number): LanguageKeyAccess | undefined {
	for (const match of text.matchAll(LANGUAGE_GET_RE)) {
		const key = match[1];
		const start = match.index! + match[0].indexOf(key);
		const end = start + key.length;
		if (offset >= start && offset <= end) {
			return { key, start, end };
		}
	}
	return undefined;
}

export function findLoadControllerLiteralAtOffset(
	text: string,
	offset: number
): LoadRouteLiteral | undefined {
	for (const match of text.matchAll(LOAD_CONTROLLER_LITERAL_RE)) {
		const route = match[1];
		const start = match.index! + match[0].indexOf(route);
		const end = start + route.length;
		if (offset >= start && offset <= end) {
			return { route, start, end };
		}
	}
	return undefined;
}

export function findActionRouteAtOffset(text: string, offset: number): LoadRouteLiteral | undefined {
	for (const match of text.matchAll(ACTION_ROUTE_RE)) {
		const route = match[1];
		const start = match.index! + match[0].indexOf(route);
		const end = start + route.length;
		if (offset >= start && offset <= end) {
			return { route, start, end };
		}
	}
	return undefined;
}

export function findMethodLineInText(text: string, methodName: string): number | undefined {
	const re = new RegExp(`\\bfunction\\s+${methodName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`);
	const lines = text.split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		if (re.test(lines[i])) {
			return i;
		}
	}
	return undefined;
}

export function findModelAccessAtOffset(
	text: string,
	offset: number
): ModelAccessMatch | undefined {
	for (const match of text.matchAll(MODEL_ACCESS_RE)) {
		const property = match[1];
		const method = match[2];
		const propStart = match.index! + '$this->'.length;
		const propEnd = propStart + property.length;

		if (method) {
			const methodStart = propEnd + 2;
			const methodEnd = methodStart + method.length;
			if (offset >= methodStart && offset <= methodEnd) {
				return { property, method, start: methodStart, end: methodEnd };
			}
		}

		if (offset >= propStart && offset <= propEnd) {
			return { property, start: propStart, end: propEnd };
		}
	}
	return undefined;
}

export function scanLoadModelLiterals(text: string): LoadModelLiteral[] {
	const results: LoadModelLiteral[] = [];
	for (const match of text.matchAll(LOAD_MODEL_LITERAL_RE)) {
		const route = match[1];
		const start = match.index! + match[0].indexOf(match[1]);
		const end = start + route.length;
		results.push({
			route,
			property: routeToProperty(route),
			start,
			end,
		});
	}
	return results;
}

export function findLoadModelLiteralAtOffset(
	text: string,
	offset: number
): LoadModelLiteral | undefined {
	for (const lit of scanLoadModelLiterals(text)) {
		if (offset >= lit.start && offset <= lit.end) {
			return lit;
		}
	}
	return undefined;
}

export function findLoadModelConcatAtOffset(
	text: string,
	offset: number
): LoadModelConcat | undefined {
	for (const match of text.matchAll(LOAD_MODEL_CONCAT_RE)) {
		const prefix = match[1];
		const quoteStart = match[0].indexOf(prefix);
		const start = match.index! + quoteStart;
		const end = start + prefix.length;
		if (offset >= start && offset <= end) {
			return {
				prefix,
				propertyPrefix: routeToProperty(prefix.replace(/\/$/, '')),
				start,
				end,
			};
		}
	}
	return undefined;
}

export function findLoadModelVariableAtOffset(
	text: string,
	offset: number
): LoadModelVariable | undefined {
	for (const match of text.matchAll(LOAD_MODEL_VAR_RE)) {
		const varName = match[1];
		const start = match.index! + match[0].indexOf(varName);
		const end = start + varName.length;
		if (offset >= start && offset <= end) {
			return { varName, start, end };
		}
	}
	return undefined;
}

export function resolveVariableAssignment(
	text: string,
	varName: string,
	nearLine: number,
	windowLines = 80
): string | undefined {
	const lines = text.split(/\r?\n/);
	const start = Math.max(0, nearLine - windowLines);
	const end = Math.min(lines.length, nearLine + windowLines + 1);
	const slice = lines.slice(start, end).join('\n');

	let last: string | undefined;
	for (const match of slice.matchAll(VAR_ASSIGN_RE)) {
		if (match[1] === varName) {
			last = match[2];
		}
	}
	return last;
}

export function inferApplicationFromSourcePath(filePath: string): ApplicationKind | undefined {
	const normalized = filePath.replace(/\\/g, '/');
	if (/\/admin\//.test(normalized)) {
		return 'admin';
	}
	if (/\/catalog\//.test(normalized)) {
		return 'catalog';
	}
	return undefined;
}

export function generateRouteCandidates(suffix: string): string[] {
	if (!suffix) {
		return [];
	}
	const parts = suffix.split('_');
	if (parts.length === 1) {
		return [parts[0]];
	}
	const candidates: string[] = [];
	const build = (index: number, current: string[]): void => {
		if (index === parts.length) {
			candidates.push(current.join('/'));
			return;
		}
		const part = parts[index];
		if (current.length === 0) {
			build(index + 1, [part]);
		} else {
			const last = current[current.length - 1];
			build(index + 1, [...current.slice(0, -1), last + '_' + part]);
			build(index + 1, [...current, part]);
		}
	};
	build(1, [parts[0]]);
	return [...new Set(candidates)];
}
