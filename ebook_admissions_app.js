(function (root) {
    "use strict";
    const doc = root.document;
    const title = "升國中考試資訊";
    const listHash = "#admissions";
    const giftedScienceClasses = [
        "115小六資優自然週六上午班",
        "115小六資優自然週日下午班",
        "115小六資優自然週日晚上班",
    ];
    const giftedMathClasses = ["115資優數學", "115小六資優數學", "115小六資優數學班"];
    const notice = "山熊提供升學資訊整理。報名資格、日期與辦法請以官方最新公告為準。如有疑問，請直接洽詢主辦學校或教育主管機關。";
    const documentLabels = {
        pending: "正式簡章待公布",
        information: "已公布說明會或招生資訊｜正式簡章待確認",
        draft: "簡章草案｜核定版待確認",
        official: "正式簡章已公布",
    };
    const dayEvents = [["firstExam", "初選評量"], ["firstResult", "初選結果"], ["secondExam", "複選評量"], ["result", "結果公告"]];
    const listOrder = { hsinchu_city_gifted: 0, nehs_gifted: 1, hsinchu_county_gifted: 2, sggs_admission: 3 };
    const dayMs = 86400000;
    const el = id => doc.getElementById(id);
    const escape = value => root.ResourceCatalogView.escape(value);
    let request, list, offset = 0, homeMessage = "", activeRequest = 0, session = 0, seen = "", loading = false;
    let entryButton;

    function canViewAdmissions(authSession) {
        if (!["student", "student_preview"].includes(authSession?.role)) return false;
        const { subjectKey, className, studentKey } = authSession;
        if (typeof studentKey !== "string" || !studentKey.trim()) return false;
        return (subjectKey === "science" && giftedScienceClasses.includes(className)) ||
            (subjectKey === "math" && giftedMathClasses.includes(className));
    }

    function time(value) {
        return Date.parse(value ? value + "+08:00" : "");
    }

    function dateLabel(value) {
        return value ? String(value).slice(0, 16).replace(/-/g, "/").replace("T", " ") : "";
    }

    function registrationStatus(exam, now) {
        const start = time(exam.registrationStart);
        const end = time(exam.registrationEnd);
        if (!Number.isFinite(start)) return "";
        if (now < start) return "報名將於 " + dateLabel(exam.registrationStart) + " 開放";
        if (!Number.isFinite(end)) return "已到公告的報名開放時間";
        if (now >= end) return "報名已截止";
        if (end - now <= 3 * dayMs) return "報名中｜" + dateLabel(exam.registrationEnd) + " 截止";
        return "報名中";
    }

    function stage(details, now) {
        if (details.documentStatus !== "draft") {
            const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
            const latest = dayEvents.filter(([key]) => details.dates?.[key] && details.dates[key] <= today).pop();
            if (latest) return latest[1] + "｜" + dateLabel(details.dates[latest[0]]);
        }
        return registrationStatus(details.dates || {}, now);
    }

    function dateRows(dates, draft) {
        dates = dates || {};
        const ranges = [
            ["說明會", "briefingStart", "briefingEnd"],
            ["線上報名", "registrationStart", "registrationEnd"],
            ["繳費", "paymentStart", "paymentEnd"],
        ];
        const rows = ranges.filter(([, start]) => dates[start]).map(([label, start, end]) =>
            [label, dateLabel(dates[start]) + (dates[end] ? " 至 " + dateLabel(dates[end]) : "")]);
        return rows.concat(dayEvents.filter(([key]) => dates[key]).map(([key, label]) =>
            [label + (draft ? "（草案）" : ""), dateLabel(dates[key])]));
    }

    function linkHtml(label, url) {
        try {
            const target = new URL(url);
            if (target.protocol !== "https:" || target.username || target.password) return "";
            return '<a href="' + escape(target.href) + '" target="_blank" rel="noopener noreferrer">' + escape(label) + "</a>";
        } catch {
            return "";
        }
    }

    function home() {
        const target = el("ebookAdmissionsEntry");
        target.hidden = !request || (!list?.exams.some(exam => exam.available) && !homeMessage);
        target.innerHTML = "";
        entryButton = null;
        if (target.hidden) return;
        const subtitle = list ? list.year + " 學年度｜資優鑑定・入學考試" : "資優鑑定・入學考試";
        target.innerHTML = '<button type="button" class="er-entry er-entry--review" data-admissions-action="open"><span class="er-entry-copy"><strong>' +
            title + '</strong><small>' + escape(subtitle) + '</small>' +
            '</span><span class="er-entry-action"><span>查看資訊</span><span aria-hidden="true">→</span></span></button>';
        entryButton = target.firstElementChild;
    }

    function contentWithFocus(html) {
        const target = el("ebookAdmissionsContent");
        target.innerHTML = html;
        target.querySelector("h2")?.focus({ preventScroll: true });
    }

    function statusMessage(message, retry) {
        contentWithFocus('<h2 class="er-heading" tabindex="-1">' + title + '</h2><div class="er-message" role="status">' +
            escape(message) + (retry ? ' <button type="button" data-admissions-action="retry">重新載入</button>' : "") + "</div>");
    }

    function showList() {
        const now = Date.now() + offset;
        const latestDate = list.exams.reduce((latest, exam) => exam.checkedAt > latest ? exam.checkedAt : latest, "");
        const exams = [...list.exams].sort((a, b) => (listOrder[a.key] ?? 4) - (listOrder[b.key] ?? 4));
        contentWithFocus('<header class="er-heading"><h2 tabindex="-1">' + title + '</h2><div class="ea-list-meta"><p>' + list.year +
            ' 學年度｜資優鑑定・入學考試</p>' + (latestDate ? '<p>最近查核 ' + escape(dateLabel(latestDate).slice(0, 10)) + '</p>' : "") +
            '</div></header>' + exams.map(exam => {
                const status = registrationStatus(exam, now);
                if (!exam.available) {
                    return '<article class="er-pack-choice ea-exam"><strong>' + escape(exam.title) +
                        '</strong><small>尚未發布</small></article>';
                }
                return '<button class="er-pack-choice ea-exam" type="button" data-admissions-key="' + escape(exam.key) + '">' +
                    '<strong>' + escape(exam.title) + '</strong>' +
                    (exam.priority ? '<span class="ea-priority">山熊重點追蹤</span>' : "") +
                    '<small>' + escape(documentLabels[exam.documentStatus]) + '</small>' +
                    (status ? '<small>' + escape(status) + '</small>' : "") +
                    '<small>' + escape(exam.headline) + '</small></button>';
            }).join("") + '<p class="er-footer">' + notice + '</p>');
    }

    function showDetails(details) {
        const current = stage(details, Date.now() + offset);
        const dates = dateRows(details.dates, details.documentStatus === "draft");
        const updates = Object.values(details.updates || {}).sort((a, b) => b.publishedAt - a.publishedAt);
        const brochure = details.documentStatus === "official" && details.officialPdfUrl
            ? linkHtml("閱讀／下載正式簡章", details.officialPdfUrl) : "";
        contentWithFocus('<header class="er-heading"><h2 tabindex="-1">' + escape(details.title) + '</h2><p>' +
            escape(documentLabels[details.documentStatus]) + '</p>' +
            (current ? '<p class="ea-stage">' + escape(current) + '</p>' : "") + '</header>' +
            '<article class="ea-details"><p>' + escape(details.description) + '</p>' +
            (details.eligibility ? '<h3>報名資格</h3><p>' + escape(details.eligibility) + '</p>' : "") +
            (dates.length ? '<h3>重要日期（台灣時間）</h3><dl>' + dates.map(([label, span]) =>
                '<div><dt>' + escape(label) + '</dt><dd>' + escape(span) + '</dd></div>').join("") + '</dl>' : "") +
            (details.nextSteps ? '<h3>家長可辦理事項</h3><p>' + escape(details.nextSteps) + '</p>' : "") +
            (updates.length ? '<h3>更新紀錄</h3><ul>' + updates.map(event =>
                '<li>' + escape(dateLabel(event.date) + "｜" + event.title) + '</li>').join("") + '</ul>' : "") +
            '<h3>官方來源</h3><ul class="ea-links">' +
            details.links.map(link => '<li>' + linkHtml(link.label, link.url) + '</li>').join("") +
            (brochure ? '<li>' + brochure + '</li>' : "") +
            '</ul><p>' + notice + '</p><p class="ea-checked">最後查核 ' + escape(dateLabel(details.checkedAt)) +
            (details.sourceDate ? '｜來源發布 ' + escape(dateLabel(details.sourceDate)) : "") + '</p></article>');
    }

    function navigate(path) {
        const hash = path ? listHash + "/" + path : listHash;
        if (root.location.hash !== hash) {
            root.history.pushState({ ...root.history.state, ebookAdmissionsFrom: root.location.hash }, "", hash);
        }
        route();
    }

    function back() {
        const parent = root.location.hash === listHash ? "" : listHash;
        const { ebookAdmissionsFrom, ...state } = root.history.state || {};
        if (ebookAdmissionsFrom === parent) {
            el("ebookAdmissionsBack").disabled = true;
            root.history.back();
            return;
        }
        root.history.replaceState(state, "", root.location.pathname + root.location.search + parent);
        route();
    }

    function close(restoreFocus) {
        activeRequest++;
        el("main-screen").classList.remove("admissions-open");
        el("ebookAdmissionsPage").hidden = true;
        el("ebookAdmissionsContent").innerHTML = "";
        if (restoreFocus) entryButton?.focus({ preventScroll: true });
    }

    async function route() {
        if (!request) return;
        const match = /^#admissions(?:\/([a-z_]+))?$/.exec(root.location.hash);
        if (!match) {
            if (!el("ebookAdmissionsPage").hidden) close(true);
            return;
        }
        const token = ++activeRequest;
        el("main-screen").classList.add("admissions-open");
        el("ebookAdmissionsPage").hidden = false;
        el("ebookAdmissionsBack").disabled = false;
        el("ebookAdmissionsBackLabel").textContent = match[1] ? "返回考試列表" : "返回聯絡簿";
        root.scrollTo(0, 0);
        if (!list) {
            statusMessage(homeMessage || "正在讀取升學資訊…", Boolean(homeMessage));
            return;
        }
        if (!match[1]) {
            if (list.exams.some(exam => exam.available)) showList();
            else statusMessage("升學資訊尚未發布。", false);
            return;
        }
        if (!list.exams.some(exam => exam.available && exam.key === match[1])) {
            statusMessage("這項資訊目前尚未發布。", false);
            return;
        }
        statusMessage("正在讀取考試詳情…", false);
        try {
            const response = await request({ key: match[1] });
            if (token === activeRequest) showDetails(response.details);
        } catch (error) {
            if (token === activeRequest) statusMessage("目前無法讀取這項資訊。", true);
        }
    }

    async function load() {
        if (!request || loading) return;
        loading = true;
        const token = session;
        try {
            const response = await request({});
            if (token !== session) return;
            list = response;
            offset = Number(response.now || Date.now()) - Date.now();
            homeMessage = "";
        } catch (error) {
            if (token !== session) return;
            homeMessage = "升學資訊暫時無法載入";
        } finally {
            if (token === session) loading = false;
        }
        home();
        route();
    }

    function reset() {
        session++;
        request = null;
        list = null;
        offset = 0;
        homeMessage = "";
        loading = false;
        seen = "";
        home();
        close(false);
    }

    function mount(authSession, get) {
        const identity = canViewAdmissions(authSession) &&
            [authSession.subjectKey, authSession.className, authSession.studentKey, authSession.role].join("|");
        if (identity && identity === seen) return;
        reset();
        if (!identity) return;
        seen = identity;
        request = get;
        load();
    }

    doc.addEventListener("click", event => {
        const key = event.target.closest("[data-admissions-key]")?.dataset.admissionsKey;
        const action = event.target.closest("[data-admissions-action]")?.dataset.admissionsAction;
        if (key) navigate(key);
        if (action === "open") navigate();
        if (action === "back") back();
        if (action === "retry") {
            if (list) route();
            else load();
        }
    });
    root.addEventListener("hashchange", route);
    root.EbookAdmissions = { mount, reset };
})(window);
