/**
 * The ESLint rule `kip/architecture`: refuses the protected mechanisms of `architecture-owners.cjs` outside their
 * owners, and a service of the app that injects one of the session.
 */
const fs = require('node:fs');
const path = require('node:path');
const { PROTECTED, SESSION_PROVIDERS } = require('./architecture-owners.cjs');

const APP = path.resolve(__dirname, '../../src/app');
const GLOBAL_OBJECTS = new Set(['window', 'globalThis', 'self']);
const SESSION_FROM_APP = 'A service of the app never injects one of the session ({{name}}): the session hands it plain values.';

/** The services listed in `SESSION_SERVICES`. */
function sessionServices() {
  const list = /SESSION_SERVICES = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(APP, SESSION_PROVIDERS), 'utf8'));
  const names = list?.[1].match(/\w+/g);
  if (!names) throw new Error(`kip/architecture: SESSION_SERVICES not found in ${SESSION_PROVIDERS}`);
  return new Set(names);
}

const fromApp = file => path.relative(APP, file).split(path.sep).join('/');
const nameOf = node => node?.type === 'Identifier' || node?.type === 'PrivateIdentifier' ? node.name : node?.type === 'Literal' ? String(node.value) : undefined;
const textOf = node => node?.type === 'Literal' && typeof node.value === 'string' ? node.value
  : node?.type === 'TemplateLiteral' && node.expressions.length === 0 ? node.quasis[0].value.cooked : undefined;

/** The object without what only TypeScript or `?.` adds. */
function plain(node) {
  while (node && ['TSNonNullExpression', 'TSAsExpression', 'ChainExpression'].includes(node.type)) node = node.expression;
  return node;
}

/** The service that `inject(X)` or `injector.get(X)` gives. */
function injectedService(node) {
  const call = plain(node);
  if (call?.type !== 'CallExpression') return undefined;
  const callee = plain(call.callee);
  const gives = nameOf(callee) === 'inject' || (callee?.type === 'MemberExpression' && nameOf(callee.property) === 'get');
  return gives ? nameOf(call.arguments[0]) : undefined;
}

/** Whether a class is a service that the app provides: `@Service()`, or `providedIn: 'root'`. */
function isAppService(node) {
  return (node.decorators ?? []).some(({ expression }) => {
    const name = expression.type === 'CallExpression' ? nameOf(expression.callee) : undefined;
    if (name !== 'Service' && name !== 'Injectable') return false;
    const option = key => expression.arguments[0]?.properties?.find(property => nameOf(property.key) === key)?.value;
    return name === 'Service' ? option('autoProvided')?.value !== false : option('providedIn')?.value === 'root';
  });
}

module.exports = {
  meta: {
    type: 'problem',
    docs: { description: 'Keep KIP\'s protected mechanisms to their owners' },
    schema: [],
    messages: { owned: '{{what}}: {{message}}', session: SESSION_FROM_APP }
  },
  create(context) {
    const file = fromApp(context.filename);
    const rules = PROTECTED.filter(({ owners }) => !owners.includes(file));
    const services = sessionServices();
    const { sourceCode } = context;
    /** Properties and variables that hold a service, by name. */
    const holders = new Map();
    const methodCalls = [];
    const appServices = [];

    const report = (node, what, message) => context.report({ node, messageId: 'owned', data: { what, message } });

    /** @param names The names taken from the module; null for all of it. */
    const checkModule = (node, source, names) => {
      if (source === undefined) return;
      const module = (source.startsWith('.') ? fromApp(path.resolve(path.dirname(context.filename), source)) : source).replace(/\.[jt]s$/, '');
      for (const { imports = [], message } of rules) {
        for (const wanted of imports) {
          if (wanted.module !== module) continue;
          const found = wanted.names && names ? names.filter(name => wanted.names.includes(name)) : names ?? ['*'];
          if (found.length > 0) report(node, found.join(', '), message);
        }
      }
    };
    const checkNamed = (node, kind, nameIn) => {
      if (!node.source || node[kind] === 'type') return;
      const values = node.specifiers.filter(specifier => specifier[kind] !== 'type');
      if (values.length === 0 && node.specifiers.length > 0) return;
      const whole = values.some(({ type }) => type === 'ImportNamespaceSpecifier');
      checkModule(node, textOf(node.source), whole ? null : values.map(nameIn));
    };
    const checkGlobal = (node, name) => {
      for (const { globals = [], message } of rules) if (globals.includes(name)) report(node, name, message);
    };
    const isGlobal = node => {
      for (let scope = sourceCode.getScope(node); scope; scope = scope.upper) {
        const variable = scope.set.get(node.name);
        if (variable) return variable.defs.length === 0;
      }
      return true;
    };
    const hold = (key, value) => {
      const service = injectedService(value);
      if (nameOf(key) && service) holders.set(nameOf(key), service);
    };
    const checkMember = (node, object, name) => {
      const target = plain(object);
      const on = nameOf(target?.type === 'MemberExpression' ? target.property : target);
      if (GLOBAL_OBJECTS.has(nameOf(target)) && isGlobal(target)) checkGlobal(node, name);
      for (const { members = [], message } of rules) {
        if (members.some(member => member.name === name && (!member.on || member.on === on))) report(node, `${name}()`, message);
      }
      methodCalls.push({ node, name, on, service: injectedService(target) });
    };

    return {
      ImportDeclaration: node => checkNamed(node, 'importKind', ({ imported }) => nameOf(imported) ?? 'default'),
      ExportNamedDeclaration: node => checkNamed(node, 'exportKind', ({ local }) => nameOf(local)),
      ExportAllDeclaration: node => { if (node.exportKind !== 'type') checkModule(node, textOf(node.source), null); },
      ImportExpression: node => checkModule(node, textOf(node.source), null),
      'Program:exit'(program) {
        // Every use of a name that no import or declaration of the file gives.
        const scope = sourceCode.getScope(program);
        const free = [...scope.through, ...[...scope.set.values()].filter(({ defs }) => defs.length === 0).flatMap(({ references }) => references)];
        for (const reference of new Set(free)) if (reference.isValueReference !== false) checkGlobal(reference.identifier, reference.identifier.name);
        for (const { node, name, on, service } of methodCalls) {
          for (const { injected = [], message } of rules) {
            if (injected.some(entry => entry.methods.includes(name) && entry.service === (service ?? holders.get(on)))) report(node, `${name}()`, message);
          }
        }
      },
      MemberExpression: node => checkMember(node, node.object, node.computed ? textOf(node.property) : nameOf(node.property)),
      PropertyDefinition: node => hold(node.key, node.value),
      VariableDeclarator(node) {
        hold(node.id, node.init);
        // const { reload } = location;
        if (node.id.type !== 'ObjectPattern' || !node.init) return;
        for (const property of node.id.properties) {
          if (property.type === 'Property') checkMember(property, node.init, nameOf(property.key));
        }
      },
      ClassDeclaration: node => { appServices.push(isAppService(node)); },
      'ClassDeclaration:exit': () => { appServices.pop(); },
      CallExpression(node) {
        if (!appServices.at(-1) || nameOf(plain(node.callee)) !== 'inject') return;
        const name = nameOf(node.arguments[0]);
        if (services.has(name)) context.report({ node, messageId: 'session', data: { name } });
      }
    };
  }
};
