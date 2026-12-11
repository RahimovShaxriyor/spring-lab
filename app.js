'use strict';
const root = document.querySelector('#main');
const storageKey = 'spring-lab-design-preview-v1';
const statuses = ['Не начато', 'В процессе', 'Завершено'];
const zone = 'Asia/Tashkent';
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle:'medium', timeZone:zone });
const dayKeys = new Intl.DateTimeFormat('sv-SE',{timeZone:zone});
const empty = () => ({records:{},plans:{},custom:[]});
let data = empty();
try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (stored) data = {...empty(), ...stored};
} catch {}
let weekOffset = 0;
let toastTimer;
const filters = {query:'',topic:'',level:'',status:''};

function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, character =>
        ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
}

function notify(message) {
    document.querySelector('#toast').textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => document.querySelector('#toast').textContent = '', 4200);
}

function save() {
    try {
        localStorage.setItem(storageKey, JSON.stringify(data));
        return true;
    } catch {
        notify('Браузер не смог сохранить данные.');
        return false;
    }
}

function all() { return [...lessons,...data.custom]; }
function record(id) { return data.records[id] ?? {}; }
function state(id) { return record(id).status || statuses[0]; }
function chosen(items,value) {
    return items.map(item => '<option'+(item === value?' selected':'')+'>'+escapeHtml(item)+'</option>').join('');
}
function badge(id) {
    const status = state(id);
    return '<span class="tag '+({[statuses[1]]:'doing',[statuses[2]]:'done'}[status] || '')+'">'+status+'</span>';
}
function card(task, meta = '') {
    return `<a class="task" href="#task/${task.id}"><span class="task-icon" aria-hidden="true">{ }</span><div><h3>${escapeHtml(task.title)}</h3><small>${escapeHtml(task.topic)} · ${escapeHtml(task.level)}${meta ? ' · '+escapeHtml(meta) : ''}</small></div>${badge(task.id)}</a>`;
}
function completed() { return all().filter(task => state(task.id) === statuses[2]); }
function percent(count,total) { return total ? Math.round(count / total * 100) : 0; }
function fmt(value) { return value ? dateFormat.format(new Date(value)) : '—'; }
function weekStart(offset) {
    const day = new Date(dayKeys.format(new Date()) + 'T12:00:00Z');
    day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7 + offset * 7);
    return day;
}
function getPlan(start) {
    const key = dayKeys.format(start);
    if (data.plans[key]) return data.plans[key];
    if (weekOffset < 0) {
        const end = new Date(+start + 7*86400000);
        return completed().filter(task => {
            const day = dayKeys.format(new Date(record(task.id).completedAt));
            return day >= key && day < dayKeys.format(end);
        }).map(task => task.id);
    }
    return all().filter(task => state(task.id) !== statuses[2])
        .slice(weekOffset * 3, weekOffset * 3 + 3).map(task => task.id);
}
function freezeWeek() {
    weekOffset = 0;
    const start = weekStart(0);
    const key = dayKeys.format(start);
    if (!data.plans[key]) {
        data.plans[key] = getPlan(start);
        save();
    }
}
freezeWeek();
function intro(title, description) {
    return `<header class="intro"><h1>${title}</h1><p class="muted">${description}</p></header>`;
}
function week() {
    const start = weekStart(weekOffset);
    const end = new Date(+start + 6*86400000);
    const plan = getPlan(start).map(id => all().find(task => task.id === id)).filter(Boolean);
    const done = plan.filter(task => state(task.id) === statuses[2]).length;
    const next = plan.find(task => state(task.id) !== statuses[2]);
    return `<section class="hero"><div class="hero-art"></div><span class="hero-mark" aria-hidden="true">{ }</span><div class="hero-content"><div class="eyebrow">Практика Java и Spring Boot</div><h1>Моя неделя</h1><p>${next ? 'Следующее задание — '+escapeHtml(next.title)+'.' : 'Откройте каталог, чтобы выбрать следующее задание.'}</p><a class="btn primary" href="${next ? '#task/'+next.id : '#tasks'}">${next ? 'Открыть задание' : 'Все задания'}</a></div></section>
    <section class="stats" aria-label="Сводка"><div class="stat"><small>В плане</small><strong>${plan.length}</strong><small>заданий на неделю</small></div><div class="stat"><small>Завершено за неделю</small><strong>${done} / ${plan.length}</strong><progress class="progress" aria-label="План недели" value="${done}" max="${plan.length || 1}"></progress></div><div class="stat"><small>Учебный маршрут</small><strong>${percent(completed().length,all().length)}%</strong><small>всех заданий пройдено</small></div></section>
    <section><header class="section-head"><div><h2>Недельный план</h2><p class="muted">${fmt(start)} — ${fmt(end)}</p></div><div class="week-nav"><button class="btn" data-week="-1" type="button">Предыдущая</button><button class="btn" data-week="1" type="button">Следующая</button></div></header>
    <div class="stack">${plan.map((task,index) => card(task, ['Понедельник','Среда','Пятница'][index] || 'Дополнительно')).join('') || '<p class="empty">На эту неделю заданий пока нет.</p>'}</div>
    <form id="plan-form" class="actions spaced"><label>Добавить в план<select name="task" required><option value="">Выберите задание</option>${all().filter(task => !plan.includes(task)).map(task => '<option value="'+task.id+'">'+escapeHtml(task.title)+'</option>').join('')}</select></label><button class="btn" type="submit">Добавить</button>${weekOffset === 0 ? '<button class="btn" type="button" id="fill">Подобрать ещё 3 задания</button>' : ''}</form><p class="muted spaced">Прогресс и записи сохраняются в этом браузере.</p></section>`;
}
function matches() {
    const query = filters.query.trim().toLocaleLowerCase('ru');
    return all().filter(task => (!filters.topic || task.topic === filters.topic)
        && (!filters.level || task.level === filters.level)
        && (!filters.status || state(task.id) === filters.status)
        && (!query || Object.values({...task,...record(task.id)}).join(' ').toLocaleLowerCase('ru').includes(query)));
}
function results() {
    const list = matches();
    return list.map(task => card(task)).join('') || '<p class="empty">Заданий по этим условиям нет.</p>';
}
function catalog() {
    return intro('Все задания','Поиск по материалам, своему коду, заметкам и ошибкам.')+
    `<div class="filters"><input id="query" type="search" aria-label="Поиск по материалам" placeholder="Поиск по материалам" value="${escapeHtml(filters.query)}"><select id="topic" aria-label="Тема"><option value="">Все темы</option>${chosen([...new Set(all().map(task => task.topic))],filters.topic)}</select><select id="level" aria-label="Сложность"><option value="">Любая сложность</option>${chosen(['Базовый','Средний','Продвинутый'],filters.level)}</select><select id="status" aria-label="Статус"><option value="">Любой статус</option>${chosen(statuses,filters.status)}</select><a class="btn" href="#new">Своё задание</a></div><div id="results" class="stack" aria-live="polite">${results()}</div>`;
}
function history() {
    const items = completed().sort((a,b) => record(b.id).completedAt.localeCompare(record(a.id).completedAt));
    return intro('История','Завершённые задания и даты их выполнения.')+
        '<div class="stack">'+(items.map(task => card(task,fmt(record(task.id).completedAt))).join('') ||
        '<p class="empty">Здесь появится первое завершённое задание. <a href="#week">Открыть недельный план</a></p>')+'</div>';
}
const stages = [
    ['Транзакции',['atomicity','rollback','isolation'],'Объяснить откат и воспроизвести разницу между уровнями изоляции.'],
    ['Конкурентный доступ',['optimistic','pessimistic','concurrency'],'Защитить баланс при одновременных запросах и объяснить выбор механизма.'],
    ['Защищённый API',['security','rest'],'Проверить роли, валидацию и HTTP-ответы.'],
    ['Работа с данными',['postgres','jpa'],'Защитить инварианты в БД и устранить N+1.'],
    ['Тестирование и поставка',['testing','docker','ci'],'Запустить тесты на PostgreSQL, собрать образ и подключить CI.'],
    ['Эксплуатация',['production'],'Проверить здоровье приложения и измерить подтверждённые переводы.']
];
function roadmap() {
    const done = lessons.filter(task => state(task.id) === statuses[2]).length;
    return intro('Прогресс до Middle','Дорожная карта навыков для Java Backend Developer.')+
    `<div class="panel"><h2>${done} из ${lessons.length} заданий маршрута завершено</h2><progress class="progress" max="${lessons.length}" value="${done}" aria-label="Прогресс маршрута"></progress><p class="muted">Процент показывает прохождение практики. Ориентир по навыку указан в каждом блоке.</p></div>
    <div class="grid roadmap">${stages.map(([title,ids,criterion]) => {
        const count = ids.filter(id => state(id) === statuses[2]).length;
        return `<section class="panel"><div class="section-head"><h3>${title}</h3><span class="tag">${count} / ${ids.length}</span></div><p class="muted">${criterion}</p><div class="road-links">${ids.map(id => '<a href="#task/'+id+'">'+escapeHtml(lessons.find(task => task.id === id).title)+'</a>').join('')}</div></section>`;
    }).join('')}</div>`;
}
function reveal(label,value,code = false) {
    return `<details><summary>${label}</summary>${code ? '<pre><code>'+escapeHtml(value || 'Пока пусто')+'</code></pre>' : '<p>'+escapeHtml(value || 'Пока пусто')+'</p>'}</details>`;
}
function field(label,name,value = '',type = 'text') {
    return `<label>${label}${type === 'area' ? '<textarea name="'+name+'" '+(name === 'code'?'class="code-input"':'')+'>'+escapeHtml(value)+'</textarea>' : '<input type="'+type+'" name="'+name+'" value="'+escapeHtml(value)+'" '+(type === 'url'?'placeholder="https://github.com/..."':'')+'>'}</label>`;
}
function detail(task) {
    const user = record(task.id);
    const github = /^https:\/\/github\.com\//i.test(user.github || '') ? `<a class="btn" href="${escapeHtml(user.github)}" target="_blank" rel="noopener noreferrer">Открыть GitHub</a>` : '';
    return `<div class="row"><a class="btn" href="#tasks">Каталог</a>${badge(task.id)}</div><div class="spaced">${intro(escapeHtml(task.title),escapeHtml(task.topic)+' · '+escapeHtml(task.level))}</div>
    <div class="detail"><section class="panel"><div class="eyebrow">Пошаговая тренировка</div><h2>Задание</h2><p>${escapeHtml(task.assignment)}</p><div class="steps">${reveal('Объяснение',task.explanation)}${reveal('Открыть подсказку',task.hint)}${reveal('Открыть решение',task.solution,true)}${reveal('Открыть тесты',task.tests,true)}${reveal('Проверка результата',task.check)}</div></section>
    <section class="panel"><h2>Мой журнал</h2><p class="muted" id="updated">Последнее обновление · ${fmt(user.updatedAt)}</p><form class="form-grid" id="journal" data-id="${task.id}"><label>Статус<select name="status">${chosen(statuses,state(task.id))}</select></label>${field('Мой код','code',user.code,'area')}${field('GitHub-ссылка','github',user.github,'url')}${github}${field('Ошибки','errors',user.errors,'area')}${field('Заметки','notes',user.notes,'area')}${field('Следующий шаг','next',user.next ?? task.next,'area')}<button class="btn primary" type="submit">Сохранить запись</button></form></section></div>`;
}
function createForm() {
    return intro('Своё задание','Добавьте упражнение в каталог, чтобы включать его в следующие недели.')+
    `<form id="create" class="panel form-grid"><label>Название<input name="title" required></label><label>Тема<input name="topic" required></label><label>Уровень сложности<select name="level">${chosen(['Базовый','Средний','Продвинутый'],'')}</select></label><label>Задание<textarea name="assignment" required></textarea></label>${field('Объяснение','explanation','','area')}${field('Подсказка','hint','','area')}${field('Решение','solution','','area')}${field('Тесты','tests','','area')}${field('Проверка результата','check','','area')}${field('Следующий шаг','next','','area')}<div class="actions"><button class="btn primary">Создать задание</button><a href="#tasks" class="btn">В каталог</a></div></form>`;
}
function updateFilters(event) {
    const {id,value} = event.target;
    if (!Object.hasOwn(filters,id)) return;
    filters[id] = value;
    document.querySelector('#results').innerHTML = results();
}
root.addEventListener('input',updateFilters);
root.addEventListener('change',updateFilters);
root.addEventListener('click',event => {
    const move = event.target.closest('[data-week]');
    if (move) {
        weekOffset += Number(move.dataset.week);
        render();
    }
    if (event.target.id === 'fill') {
        const start = weekStart(0);
        const ids = getPlan(start);
        const extra = all().filter(task => !ids.includes(task.id) && state(task.id) !== statuses[2]).slice(0,3);
        if (!extra.length) return notify('В каталоге больше нет новых заданий.');
        data.plans[dayKeys.format(start)] = [...ids,...extra.map(task => task.id)];
        if (save()) notify('Задания добавлены в план.');
        render();
    }
});
root.addEventListener('submit',event => {
    event.preventDefault();
    const form = event.target;
    const values = Object.fromEntries(new FormData(form));
    if (form.id === 'journal') {
        const id = form.dataset.id;
        if (values.github && !/^https:\/\/github\.com\/[^/]/i.test(values.github)) {
            return notify('Введите ссылку на github.com.');
        }
        const now = new Date().toISOString();
        data.records[id] = {...record(id), ...values,updatedAt:now,
            completedAt: values.status === statuses[2] ? record(id).completedAt || now : ''};
        const opened = [...root.querySelectorAll('details')].map(item => item.open);
        const scroll = window.scrollY;
        if (save()) notify('Запись сохранена.');
        render();
        root.querySelectorAll('details').forEach((item,index) => item.open = opened[index]);
        window.scrollTo(0,scroll);
    }
    if (form.id === 'plan-form') {
        const start = weekStart(weekOffset);
        data.plans[dayKeys.format(start)] = [...new Set([...getPlan(start),values.task])];
        if (save()) notify('Задание добавлено в план.');
        render();
    }
    if (form.id === 'create') {
        for (const key of Object.keys(values)) values[key] = values[key].trim();
        if (!values.title || !values.topic || !values.assignment) return notify('Заполните название, тему и задание.');
        const id = crypto.randomUUID();
        data.custom.push({id,...values});
        data.records[id] = {updatedAt:new Date().toISOString()};
        if (save()) notify('Задание создано.');
        location.hash = '#task/'+id;
    }
});
window.addEventListener('hashchange', () => { render(); window.scrollTo(0,0); });
