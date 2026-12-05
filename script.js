"use strict";

/* =========================================================
 *  Analyseur d'expressions (sans eval)
 *
 *  Grammaire :
 *    expr    := term (('+' | '-') term)*
 *    term    := unary (('*' | '/') unary | <implicite> unary)*
 *    unary   := ('+' | '-') unary | postfix
 *    postfix := primary '%'*
 *    primary := nombre | '(' expr ')'
 *
 *  Pourcentage :
 *    - seul, x% vaut x / 100           (50% → 0.5, 200 × 10% → 20)
 *    - après + ou −, a ± b% vaut a ± a×b/100   (200 + 10% → 220)
 * ========================================================= */

class CalcError extends Error {}

function tokenize(input) {
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === " ") {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = "";
      while (i < input.length && /[0-9.]/.test(input[i])) num += input[i++];
      if (num === "." || (num.match(/\./g) || []).length > 1) {
        throw new CalcError("Nombre invalide");
      }
      tokens.push({ type: "num", value: parseFloat(num) });
      continue;
    }
    if ("+-*/%()".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    throw new CalcError(`Caractère invalide : ${ch}`);
  }
  return tokens;
}

function parse(input) {
  const tokens = tokenize(input);
  let pos = 0;

  const peek = () => tokens[pos];
  const isOp = (tok, v) => tok && tok.type === "op" && tok.value === v;

  function parseExpr() {
    let left = parseTerm().value;
    while (isOp(peek(), "+") || isOp(peek(), "-")) {
      const op = tokens[pos++].value;
      const right = parseTerm();
      // a + b% → a + a × b / 100
      const r = right.isPercent ? left * right.value : right.value;
      left = op === "+" ? left + r : left - r;
    }
    return left;
  }

  function parseTerm() {
    let result = parseUnary();
    let single = true;
    for (;;) {
      const tok = peek();
      if (isOp(tok, "*") || isOp(tok, "/")) {
        pos++;
        const right = parseUnary().value;
        if (tok.value === "/") {
          if (right === 0) throw new CalcError("Division par zéro");
          result = { value: result.value / right };
        } else {
          result = { value: result.value * right };
        }
        single = false;
      } else if (tok && (tok.type === "num" || isOp(tok, "("))) {
        // Multiplication implicite : 2(3+4), (1+2)(3+4)
        result = { value: result.value * parseUnary().value };
        single = false;
      } else {
        break;
      }
    }
    return { value: result.value, isPercent: single && result.isPercent };
  }

  function parseUnary() {
    if (isOp(peek(), "-")) {
      pos++;
      const r = parseUnary();
      return { value: -r.value, isPercent: r.isPercent };
    }
    if (isOp(peek(), "+")) {
      pos++;
      return parseUnary();
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let value = parsePrimary();
    let isPercent = false;
    while (isOp(peek(), "%")) {
      pos++;
      value /= 100;
      isPercent = true;
    }
    return { value, isPercent };
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new CalcError("Expression incomplète");
    if (tok.type === "num") {
      pos++;
      return tok.value;
    }
    if (isOp(tok, "(")) {
      pos++;
      const value = parseExpr();
      if (!isOp(peek(), ")")) throw new CalcError("Parenthèse manquante");
      pos++;
      return value;
    }
    throw new CalcError("Expression invalide");
  }

  if (tokens.length === 0) throw new CalcError("Expression vide");
  const value = parseExpr();
  if (pos < tokens.length) throw new CalcError("Expression invalide");
  if (!Number.isFinite(value)) throw new CalcError("Résultat trop grand");
  return value;
}

/* =========================================================
 *  Formatage
 * ========================================================= */

function roundResult(n) {
  // Supprime les erreurs d'arrondi flottant (0.1 + 0.2 → 0.3)
  const r = parseFloat(n.toPrecision(12));
  return Object.is(r, -0) ? 0 : r;
}

function formatNumber(n) {
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-9)) {
    return n.toExponential(8).replace(/\.?0+e/, "e").replace(".", ",");
  }
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 10 });
}

function formatExpression(expr) {
  return expr
    .replace(/\*/g, " × ")
    .replace(/\//g, " ÷ ")
    .replace(/\+/g, " + ")
    .replace(/-/g, " − ")
    .replace(/\./g, ",")
    .replace(/\s+/g, " ")
    .trim();
}

/* =========================================================
 *  État et saisie
 * ========================================================= */

const exprEl = document.getElementById("expression");
const resultEl = document.getElementById("result");

let expr = "";          // expression interne (avec * / - .)
let justEvaluated = false;

const OPERATORS = "+-*/";
const lastChar = () => expr.slice(-1);
const openParens = () =>
  (expr.match(/\(/g) || []).length - (expr.match(/\)/g) || []).length;
const currentNumber = () => (expr.match(/[0-9.]*$/) || [""])[0];

function input(ch) {
  if (justEvaluated) {
    // Après "=", un chiffre démarre un nouveau calcul, un opérateur poursuit
    if (/[0-9.(]/.test(ch)) expr = "";
    justEvaluated = false;
  }

  const last = lastChar();

  if (/[0-9]/.test(ch)) {
    if (last === ")" || last === "%") expr += "*";
    // Évite les zéros de tête inutiles ("007" → "7")
    if (currentNumber() === "0") expr = expr.slice(0, -1);
    expr += ch;
  } else if (ch === ".") {
    if (currentNumber().includes(".")) return;
    if (last === ")" || last === "%") expr += "*";
    if (!/[0-9]/.test(lastChar())) expr += "0";
    expr += ".";
  } else if (OPERATORS.includes(ch)) {
    if (expr === "" || last === "(") {
      if (ch === "-") expr += "-";       // moins unaire autorisé
      return render();
    }
    if (OPERATORS.includes(last)) {
      // Remplace l'opérateur précédent (sauf "×−" / "÷−" pour les négatifs)
      if (ch === "-" && (last === "*" || last === "/")) {
        expr += "-";
      } else {
        expr = expr.replace(/[+\-*/]+$/, "");
        if (expr === "" || lastChar() === "(") {
          if (ch === "-") expr += "-";
          return render();
        }
        expr += ch;
      }
    } else {
      if (last === ".") expr += "0";
      expr += ch;
    }
  } else if (ch === "%") {
    if (/[0-9)%]/.test(last)) expr += "%";
  } else if (ch === "(") {
    if (/[0-9.)%]/.test(last)) expr += "*";
    expr += "(";
  } else if (ch === ")") {
    if (openParens() > 0 && /[0-9.)%]/.test(last)) expr += ")";
  }

  render();
}

function backspace() {
  if (justEvaluated) {
    justEvaluated = false;
  }
  expr = expr.slice(0, -1);
  render();
}

function clearAll() {
  expr = "";
  justEvaluated = false;
  render();
}

function evaluate() {
  if (expr === "") return;
  // Ferme automatiquement les parenthèses ouvertes
  const full = expr.replace(/[+\-*/(]+$/, "") + ")".repeat(Math.max(0, openParens()));
  try {
    const value = roundResult(parse(full));
    exprEl.textContent = formatExpression(full) + " =";
    resultEl.textContent = formatNumber(value);
    resultEl.className = "result";
    expr = String(value);
    justEvaluated = true;
  } catch (err) {
    if (!(err instanceof CalcError)) throw err;
    resultEl.textContent = err.message;
    resultEl.className = "result error";
  }
}

function render() {
  exprEl.textContent = formatExpression(expr);
  resultEl.className = "result";

  if (expr === "") {
    resultEl.textContent = "0";
    return;
  }

  // Aperçu en direct du résultat
  try {
    const full = expr + ")".repeat(Math.max(0, openParens()));
    resultEl.textContent = formatNumber(roundResult(parse(full)));
    resultEl.classList.add("preview");
  } catch {
    resultEl.textContent = "";
  }
}

/* =========================================================
 *  Événements : souris et clavier
 * ========================================================= */

document.querySelector(".keys").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const { action, value } = btn.dataset;
  if (action === "clear") clearAll();
  else if (action === "backspace") backspace();
  else if (action === "evaluate") evaluate();
  else if (value) input(value);
  btn.blur();
});

const KEY_MAP = {
  Enter: "evaluate",
  "=": "evaluate",
  Backspace: "backspace",
  Escape: "clear",
  Delete: "clear",
  ",": ".",
  x: "*",
  X: "*",
};

function flash(selector) {
  const btn = document.querySelector(selector);
  if (!btn) return;
  btn.classList.add("pressed");
  setTimeout(() => btn.classList.remove("pressed"), 100);
}

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const mapped = KEY_MAP[e.key] ?? e.key;

  if (mapped === "evaluate") {
    e.preventDefault();
    flash('[data-action="evaluate"]');
    evaluate();
  } else if (mapped === "backspace") {
    e.preventDefault();
    flash('[data-action="backspace"]');
    backspace();
  } else if (mapped === "clear") {
    flash('[data-action="clear"]');
    clearAll();
  } else if (/^[0-9.+\-*/%()]$/.test(mapped)) {
    e.preventDefault(); // évite la recherche rapide de Firefox sur "/"
    flash(`[data-value="${CSS.escape(mapped)}"]`);
    input(mapped);
  }
});

render();
