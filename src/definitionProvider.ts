import * as vscode from 'vscode';
import { OpencartModelResolver } from './opencartModelResolver';
import {
	findActionRouteAtOffset,
	findLanguageGetAtOffset,
	findLoadControllerLiteralAtOffset,
	findLoadLanguageLiteralAtOffset,
	findLoadLanguageVariableAtOffset,
	findLoadLibraryLiteralAtOffset,
	findLoadLibraryVariableAtOffset,
	findLoadModelConcatAtOffset,
	findNewInstanceClassAtOffset,
	findLoadModelLiteralAtOffset,
	findLoadModelVariableAtOffset,
	findModelAccessAtOffset,
	findThisMemberAccessAtOffset,
	findVarMemberAccessAtOffset,
	isControllerSourceFile,
	isInjectedControllerProperty,
	isInjectedModelProperty,
	isLoaderSubCallProperty,
	isRegistryModelProperty,
	offsetAt,
	scanInjectedControllerAssignments,
	scanInjectedInstanceAssignments,
	scanInjectedModelAssignments,
	resolveVariableAssignment,
} from './phpDocument';

const SKIP_SAME_FILE_THIS_MEMBERS = new Set([
	'request',
	'session',
	'config',
	'language',
	'document',
	'db',
	'load',
	'url',
	'response',
	'log',
	'registry',
	'user',
	'cache',
]);

export class OpencartDefinitionProvider implements vscode.DefinitionProvider {
	constructor(private readonly getResolver: () => OpencartModelResolver | undefined) {}

	async provideDefinition(
		document: vscode.TextDocument,
		position: vscode.Position
	): Promise<vscode.Definition | vscode.LocationLink[] | null | undefined> {
		const resolver = this.getResolver();
		if (!resolver) {
			return null;
		}

		const text = document.getText();
		const offset = offsetAt(document, position);
		const sourcePath = document.uri.fsPath;

		const modelAccess = findModelAccessAtOffset(text, offset);
		if (modelAccess) {
			return resolver.resolvePropertyDefinition(
				modelAccess.property,
				modelAccess.method,
				text,
				sourcePath
			);
		}

		const memberAccess = findThisMemberAccessAtOffset(text, offset);
		if (memberAccess) {
			const { property, method } = memberAccess;

			if (isLoaderSubCallProperty(property, method)) {
				// $this->load->model / controller — handled by literal scans below
			} else if (isRegistryModelProperty(property)) {
				const result = await resolver.resolvePropertyDefinition(
					property,
					method,
					text,
					sourcePath
				);
				if (result) {
					return result;
				}
			} else {
				const instanceAssignments = scanInjectedInstanceAssignments(text);
				if (instanceAssignments.has(property)) {
					const inst = await resolver.resolveInjectedInstanceDefinition(
						property,
						method,
						text,
						sourcePath
					);
					if (inst) {
						return inst;
					}
				}

				if (isInjectedControllerProperty(property)) {
					const ctrl = await resolver.resolveInjectedControllerDefinition(
						property,
						method,
						text,
						sourcePath
					);
					if (ctrl) {
						return ctrl;
					}
				}

				if (isInjectedModelProperty(property)) {
					const mdl = await resolver.resolveInjectedPropertyDefinition(
						property,
						method,
						text,
						sourcePath
					);
					if (mdl) {
						return mdl;
					}
				}

				if (
					method &&
					isControllerSourceFile(sourcePath) &&
					!SKIP_SAME_FILE_THIS_MEMBERS.has(property)
				) {
					const sameFile = resolver.resolveSameFileControllerMethod(document, method);
					if (sameFile) {
						return sameFile;
					}
				}
			}
		}

		const varAccess = findVarMemberAccessAtOffset(text, offset);
		if (varAccess) {
			const instanceAssignments = scanInjectedInstanceAssignments(text);
			if (instanceAssignments.has(varAccess.varName)) {
				const inst = await resolver.resolveInjectedInstanceDefinition(
					varAccess.varName,
					varAccess.method,
					text,
					sourcePath
				);
				if (inst) {
					return inst;
				}
			}
		}

		const newInstance = findNewInstanceClassAtOffset(text, offset);
		if (newInstance) {
			return resolver.resolveClassDefinition(
				newInstance.className,
				undefined,
				sourcePath
			);
		}

		const loadController = findLoadControllerLiteralAtOffset(text, offset);
		if (loadController) {
			return resolver.resolveControllerRouteDefinition(loadController.route, sourcePath);
		}

		const loadLanguage = findLoadLanguageLiteralAtOffset(text, offset);
		if (loadLanguage) {
			return resolver.resolveLanguageRouteDefinition(loadLanguage.route, sourcePath);
		}

		const loadLibrary = findLoadLibraryLiteralAtOffset(text, offset);
		if (loadLibrary) {
			return resolver.resolveLibraryRouteDefinition(loadLibrary.route);
		}

		const languageGet = findLanguageGetAtOffset(text, offset);
		if (languageGet) {
			return resolver.resolveLanguageKeyDefinition(languageGet.key, text, sourcePath);
		}

		const actionRoute = findActionRouteAtOffset(text, offset);
		if (actionRoute) {
			return resolver.resolveControllerRouteDefinition(actionRoute.route, sourcePath);
		}

		const loadLiteral = findLoadModelLiteralAtOffset(text, offset);
		if (loadLiteral) {
			return resolver.resolveRouteDefinition(loadLiteral.route, sourcePath);
		}

		const loadConcat = findLoadModelConcatAtOffset(text, offset);
		if (loadConcat) {
			const locations = await resolver.resolveConcatPrefixDefinitions(
				loadConcat.prefix,
				sourcePath
			);
			return locations ?? null;
		}

		const loadVar = findLoadModelVariableAtOffset(text, offset);
		if (loadVar) {
			const route = resolveVariableAssignment(text, loadVar.varName, position.line);
			if (route) {
				return resolver.resolveRouteDefinition(route, sourcePath);
			}
			return null;
		}

		const loadLanguageVar = findLoadLanguageVariableAtOffset(text, offset);
		if (loadLanguageVar) {
			const route = resolveVariableAssignment(text, loadLanguageVar.varName, position.line);
			if (route) {
				return resolver.resolveLanguageRouteDefinition(route, sourcePath);
			}
			return null;
		}

		const loadLibraryVar = findLoadLibraryVariableAtOffset(text, offset);
		if (loadLibraryVar) {
			const route = resolveVariableAssignment(text, loadLibraryVar.varName, position.line);
			if (route) {
				return resolver.resolveLibraryRouteDefinition(route);
			}
			return null;
		}

		const wordRange = document.getWordRangeAtPosition(position);
		if (wordRange) {
			const word = document.getText(wordRange);
			if (word.startsWith('model_')) {
				const lineText = document.lineAt(position.line).text;
				const lineOffset = offset - document.offsetAt(new vscode.Position(position.line, 0));
				const access = findModelAccessAtOffset(lineText, lineOffset);
				if (access && access.property === word) {
					return resolver.resolvePropertyDefinition(access.property, undefined, text, sourcePath);
				}
				return resolver.resolvePropertyDefinition(word, undefined, text, sourcePath);
			}

			if (isInjectedModelProperty(word) || scanInjectedModelAssignments(text).has(word)) {
				const mdl = await resolver.resolveInjectedPropertyDefinition(
					word,
					undefined,
					text,
					sourcePath
				);
				if (mdl) {
					return mdl;
				}
			}

			if (scanInjectedInstanceAssignments(text).has(word)) {
				const inst = await resolver.resolveInjectedInstanceDefinition(
					word,
					undefined,
					text,
					sourcePath
				);
				if (inst) {
					return inst;
				}
			}

			if (isInjectedControllerProperty(word)) {
				return resolver.resolveInjectedControllerDefinition(word, undefined, text, sourcePath);
			}
		}

		return null;
	}
}
