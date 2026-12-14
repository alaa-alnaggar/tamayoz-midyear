(function () {
    'use strict';

    var DATA = window.QUIZ_DATA || { sections: [], total: 0 };
    var SECTIONS = DATA.sections || [];
    var TOTAL = DATA.total || 0;
    var results = {};
    var currentId = SECTIONS.length ? SECTIONS[0].id : '';

    /* ---------- answer matching ---------- */

    function fold(text) {
        return String(text == null ? '' : text)
            .toLowerCase()
            .replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'")
            .replace(/[\u2013\u2014]/g, '-')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/[.!?]+$/, '');
    }

    function expand(text) {
        return fold(text)
            .replace(/\bwon't\b/g, 'will not')
            .replace(/\bcan't\b/g, 'cannot')
            .replace(/\bshan't\b/g, 'shall not')
            .replace(/n't\b/g, ' not');
    }

    function isRight(question, given) {
        var accept = question.accept || [];
        var typed = expand(given);
        if (!typed) return false;
        for (var i = 0; i < accept.length; i++) {
            if (expand(accept[i]) === typed) return true;
        }
        return false;
    }

    function isQuiz(question) {
        return question.kind === 'text' || question.kind === 'mcq';
    }

    /* ---------- tiny DOM helper ---------- */

    function node(tag, className, text) {
        var el = document.createElement(tag);
        if (className) el.className = className;
        if (text != null) el.textContent = text;
        return el;
    }

    function sectionById(id) {
        for (var i = 0; i < SECTIONS.length; i++) {
            if (SECTIONS[i].id === id) return SECTIONS[i];
        }
        return null;
    }

    /* ---------- pieces ---------- */

    function feedback(question, answer) {
        var ok = answer.ok;
        var p = node('p', 'qz-fb ' + (ok ? 'qz-fb-ok' : 'qz-fb-bad'));
        var mark = node('span', null, ok ? '✓' : '✗');
        mark.setAttribute('aria-hidden', 'true');
        p.appendChild(mark);
        if (ok) {
            p.appendChild(document.createTextNode(' Correct'));
        } else {
            var right = question.kind === 'mcq'
                ? (question.options || [])[question.correct || 0] || ''
                : question.answer || '';
            p.appendChild(document.createTextNode(' Wrong — correct answer: '));
            p.appendChild(node('bdi', 'qz-ans', right));
        }
        return p;
    }

    function textQuestion(question) {
        var answer = results[question.id];
        var done = Boolean(answer);
        var wrap = node('div', 'qz-q');
        wrap.appendChild(node('span', 'qz-n', question.n));
        var body = node('div', 'qz-body');
        var sent = node('p', 'qz-sent');
        sent.setAttribute('dir', 'ltr');
        if (question.before) sent.appendChild(document.createTextNode(question.before));
        if (question.paren) sent.appendChild(document.createTextNode('('));
        sent.appendChild(node('span', 'qz-gap', '………'));
        if (question.paren) sent.appendChild(document.createTextNode(')'));
        if (question.after) sent.appendChild(document.createTextNode(question.after));
        body.appendChild(sent);

        var row = node('div', 'qz-row');
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'qz-input' + (done ? (answer.ok ? ' qz-ok' : ' qz-bad') : '');
        input.placeholder = question.paren ? 'Type the verb' : 'Type the answer';
        input.autocomplete = 'off';
        input.autocapitalize = 'none';
        input.autocorrect = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-label', 'Answer to question ' + question.n);
        input.value = done ? answer.given : '';
        if (done) input.disabled = true;
        row.appendChild(input);

        if (done) {
            row.appendChild(feedback(question, answer));
        } else {
            var check = node('button', 'qz-check', 'Check');
            check.type = 'button';
            check.disabled = true;
            input.addEventListener('input', function () {
                check.disabled = !input.value.trim();
            });
            check.addEventListener('click', function () {
                var given = input.value.trim();
                if (!given) return;
                record(question, { ok: isRight(question, given), given: given });
            });
            input.addEventListener('keydown', function (event) {
                if (event.key === 'Enter') check.click();
            });
            row.appendChild(check);
            setTimeout(function () { try { input.focus({ preventScroll: true }); } catch (e) {} }, 0);
        }

        body.appendChild(row);
        wrap.appendChild(body);
        return wrap;
    }

    function choiceQuestion(question) {
        var answer = results[question.id];
        var done = Boolean(answer);
        var chosen = -1;
        if (done) {
            (question.options || []).forEach(function (option, index) {
                if (expand(option) === expand(answer.given)) chosen = index;
            });
        }
        var wrap = node('div', 'qz-q');
        wrap.appendChild(node('span', 'qz-n', question.n));
        var body = node('div', 'qz-body');
        var sent = node('p', 'qz-sent');
        sent.setAttribute('dir', 'ltr');
        if (question.before) sent.appendChild(document.createTextNode(question.before));
        sent.appendChild(node('span', 'qz-gap', '………'));
        if (question.after) sent.appendChild(document.createTextNode(question.after));
        body.appendChild(sent);

        var opts = node('div', 'qz-opts');
        opts.setAttribute('role', 'group');
        opts.setAttribute('aria-label', 'Options for question ' + question.n);
        (question.options || []).forEach(function (option, index) {
            var cls = 'qz-opt';
            if (done && index === question.correct) cls += ' qz-opt-ok';
            if (done && index === chosen && !answer.ok) cls += ' qz-opt-bad';
            var btn = node('button', cls, option);
            btn.type = 'button';
            btn.setAttribute('dir', 'ltr');
            if (done) {
                btn.disabled = true;
            } else {
                btn.addEventListener('click', function () {
                    record(question, {
                        ok: index === question.correct,
                        given: option
                    });
                });
            }
            opts.appendChild(btn);
        });
        body.appendChild(opts);
        var row = node('div', 'qz-row');
        if (done) row.appendChild(feedback(question, answer));
        body.appendChild(row);
        wrap.appendChild(body);
        return wrap;
    }

    function revealQuestion(question) {
        var wrap = node('div', 'qz-q');
        wrap.appendChild(node('span', 'qz-n', question.n));
        var body = node('div', 'qz-body');
        var sent = node('p', 'qz-sent', question.text);
        sent.setAttribute('dir', 'ltr');
        body.appendChild(sent);

        var holder = node('div');
        var row = node('div', 'qz-row');
        var open = false;
        var btn = node('button', 'qz-check', 'Show answer');
        btn.type = 'button';
        btn.setAttribute('aria-expanded', 'false');
        btn.addEventListener('click', function () {
            open = !open;
            holder.innerHTML = '';
            if (open) {
                var box = node('div', 'qz-answer');
                box.setAttribute('dir', 'ltr');
                box.appendChild(node('p', null, question.answer || ''));
                holder.appendChild(box);
            }
            btn.textContent = open ? 'Hide answer' : 'Show answer';
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        row.appendChild(btn);
        body.appendChild(holder);
        body.appendChild(row);
        wrap.appendChild(body);
        return wrap;
    }

    function topicRow(question) {
        var wrap = node('div', 'qz-q qz-q-topic');
        wrap.appendChild(node('span', 'qz-n', question.n));
        var body = node('div', 'qz-body');
        var p = node('p', 'qz-sent qz-topic', question.text);
        p.setAttribute('dir', 'ltr');
        body.appendChild(p);
        wrap.appendChild(body);
        return wrap;
    }

    function questionRow(question) {
        if (question.kind === 'reveal') return revealQuestion(question);
        if (question.kind === 'topic') return topicRow(question);
        if (question.kind === 'mcq') return choiceQuestion(question);
        return textQuestion(question);
    }

    function record(question, answer) {
        if (results[question.id]) return;
        results[question.id] = answer;
        renderSection();
        renderScore();
    }

    /* ---------- page parts ---------- */

    function renderNav() {
        var nav = document.getElementById('nav');
        nav.innerHTML = '';
        SECTIONS.forEach(function (section) {
            var link = node('a', null, section.navLabel);
            link.href = '#' + section.id;
            if (section.id === currentId) link.setAttribute('aria-current', 'page');
            nav.appendChild(link);
        });
    }

    function renderScore() {
        var answered = 0;
        var correct = 0;
        Object.keys(results).forEach(function (id) {
            answered += 1;
            if (results[id].ok) correct += 1;
        });
        document.getElementById('score-num').textContent = String(correct);
        document.getElementById('answered-num').textContent = String(answered);
        document.getElementById('score-total').textContent = String(TOTAL);
        document.getElementById('answered-total').textContent = String(TOTAL);
        document.getElementById('bar-fill').style.width = (TOTAL ? (answered / TOTAL) * 100 : 0) + '%';

        var percent = answered === 0 ? 0 : Math.round((correct / TOTAL) * 100);
        document.getElementById('result-num').textContent = String(correct);
        document.getElementById('result-total').textContent = String(TOTAL);
        document.getElementById('result-pct').textContent = percent + '% correct';
        var verdict = percent >= 90
            ? 'Excellent. You are ready for the exam.'
            : percent >= 75
                ? 'Very good. Go over the few mistakes and you are set.'
                : percent >= 50
                    ? 'Getting there. Review the questions you missed.'
                    : 'Review the lesson again and try once more.';
        document.getElementById('result-msg').textContent = answered === 0
            ? 'Answer a question and your score appears here.'
            : verdict;
        document.getElementById('result-sub').textContent =
            'You answered ' + answered + ' of ' + TOTAL + ' short questions: ' +
            correct + ' correct, ' + (answered - correct) + ' wrong. Only the short questions are scored.';
        document.getElementById('start-over').hidden = answered === 0;
    }

    function renderSection() {
        var section = sectionById(currentId) || SECTIONS[0];
        var view = document.getElementById('view');
        view.innerHTML = '';
        if (!section) return;

        var questions = [];
        section.blocks.forEach(function (block) {
            (block.questions || []).forEach(function (question) { questions.push(question); });
        });
        var quiz = questions.filter(isQuiz);
        var correct = quiz.filter(function (question) {
            return results[question.id] && results[question.id].ok;
        }).length;

        var line = node('p', 'qz-count-line',
            quiz.length > 0
                ? correct + ' of ' + quiz.length + ' correct'
                : questions.length + ' questions');
        view.appendChild(line);
        view.appendChild(node('h2', 'qz-title', section.titleEn || ''));
        if (section.instruction) view.appendChild(node('p', 'qz-instr', section.instruction));

        section.blocks.forEach(function (block) {
            var box = node('div', 'qz-block');
            if (block.chapter) {
                var chapter = node('p', 'qz-chapter', block.chapter);
                chapter.setAttribute('dir', 'ltr');
                box.appendChild(chapter);
            }
            if (block.heading) {
                var heading = node('p', 'qz-blockhead', block.heading);
                heading.setAttribute('dir', 'ltr');
                box.appendChild(heading);
            }
            if (block.instruction) box.appendChild(node('p', 'qz-instr qz-instr-block', block.instruction));
            if (block.words && block.words.length) {
                var bank = node('div', 'qz-bank');
                bank.setAttribute('dir', 'ltr');
                block.words.forEach(function (word) {
                    bank.appendChild(node('span', 'qz-word', word));
                });
                box.appendChild(bank);
            }
            if (block.poem && block.poem.length) {
                var poem = node('div', 'qz-poem');
                poem.setAttribute('dir', 'ltr');
                block.poem.forEach(function (lineText) {
                    poem.appendChild(node('span', null, lineText));
                });
                box.appendChild(poem);
            }
            (block.questions || []).forEach(function (question) {
                box.appendChild(questionRow(question));
            });
            view.appendChild(box);
        });
    }

    /* ---------- routing ---------- */

    function route() {
        var id = (window.location.hash || '').replace(/^#\/?/, '');
        if (!sectionById(id)) id = SECTIONS.length ? SECTIONS[0].id : '';
        var changed = id !== currentId;
        currentId = id;
        renderNav();
        renderSection();
        renderScore();
        if (changed) window.scrollTo(0, 0);
    }

    document.addEventListener('DOMContentLoaded', function () {
        var start = document.getElementById('start-over');
        start.addEventListener('click', function () {
            results = {};
            renderSection();
            renderScore();
        });
        window.addEventListener('hashchange', route);
        route();
    });
})();
