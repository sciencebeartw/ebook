// 只把選取的照片編號放入留言。每一次開圖都使用此頁的登入，網址本身不能取得照片。
(function (root) {
    'use strict';
    const courses = {
        sat: '115小六資優自然週六上午班',
        sunpm: '115小六資優自然週日下午班',
        suneve: '115小六資優自然週日晚上班'
    };
    const prefix = 'https://www.sciencebear.com.tw/ebook/#notes-v1/';
    const endpoint = 'https://asia-southeast1-sciencebear-admin.cloudfunctions.net/ebookLessonNotes';
    const urlFor = (classKey, day, ids) => prefix + Object.keys(courses).find(k => courses[k] === classKey) + '/' + day + '/' + ids.join(',');
    function parse(url) {
        if (!url.startsWith(prefix)) return null;
        const m = /^(sat|sunpm|suneve)\/(20\d\d-\d\d-\d\d)\/([a-f0-9]{32}(?:,[a-f0-9]{32}){0,23})$/.exec(url.slice(prefix.length));
        return m ? {classKey:courses[m[1]], day:m[2], ids:m[3].split(',')} : null;
    }
    function button(url, item) {
        const ref = parse(url);
        if (!ref) return '';
        const event = String(item?.clientRequestId || '').replace(/^fw_/, '');
        const attrs = item ? ' data-fb="' + encodeURIComponent(item.fbKey || '') + '" data-event="' +
            (/^p\d{12}_[a-f0-9]{64}$/.test(event) ? event : '') + '"' : '';
        return '<button type="button" class="lesson-note-open" data-notes="' + url + '"' + attrs +
            '>查看課堂筆記（' + ref.ids.length + ' 張）</button>';
    }
    function render(item, text, plain) {
        if (!text.includes(prefix)) return plain(text);
        return text.split(/\r?\n/).map(line => {
            const match = /^\[附件\](\S+)\s*$/.exec(line);
            if (!match || !parse(match[1])) return plain(line);
            if (item?.actorRole !== 'teacher' || !item.replyToFeedbackKey || item.replyWithdrawn) return '（私人課堂筆記）';
            return button(match[1], item);
        }).join('<br>');
    }
    async function request(user, payload, signal) {
        if (!user) throw Error('請先登入。');
        const token = await user.getIdToken();
        const ctrl = new AbortController();
        const cancel = () => ctrl.abort();
        if (signal?.aborted) throw Error('已取消。');
        signal?.addEventListener('abort',cancel,{once:true});
        const timeout = setTimeout(cancel,50000);
        try {
            return await receive(token,payload,ctrl.signal);
        } catch (error) {
            if (ctrl.signal.aborted) throw Error('連線逾時，請稍後重試。');
            if (error instanceof TypeError) throw Error('無法連線，請檢查網路。');
            throw error;
        } finally {
            clearTimeout(timeout);
            signal?.removeEventListener('abort',cancel);
        }
    }
    async function receive(token,payload,signal) {
        const response = await fetch(endpoint, {
            method:'POST', signal, credentials:'omit', cache:'no-store',
            headers:{Authorization:'Bearer '+token, 'Content-Type':'application/json'},
            body:JSON.stringify(payload)
        });
        if (!response.ok) {
            const message = {401:'登入已過期，請重新登入。',403:'請確認登入的班級、學生與原回覆是否仍有效。',
                409:'照片順序已異動或本堂已滿 24 張，請重新載入。',404:'照片尚未存妥，請稍後重試。'};
            throw Error(message[response.status] || '暫時無法取得筆記，請重試。');
        }
        if (!['photo','thumb'].includes(payload.action)) return response.json();
        const blob = await response.blob();
        if (blob.type !== 'image/jpeg') throw Error('圖片格式異常，請重新載入。');
        return blob;
    }
    let active;
    function close() { if (active) active.close(); }
    function show(user, ref, start = 0, receipt = {}) {
        close();
        const dlg = document.createElement('dialog');
        dlg.className = 'lesson-note-viewer';
        dlg.setAttribute('aria-label', '課堂筆記');
        dlg.innerHTML = '<header><strong></strong><button type="button" data-close>關閉</button></header>' +
            '<section><div role="status"></div><img alt="課堂板書" hidden></section>' +
            '<footer><button type="button" data-prev>上一張</button><button type="button" data-zoom>放大</button>' +
            '<button type="button" data-next>下一張</button></footer>';
        document.body.append(dlg);
        let pos = start, currentUrl, controller;
        const get = sel => dlg.querySelector(sel), img = get('img'), status = get('[role=status]');
        function cleanup() {
            controller?.abort();
            if (currentUrl) URL.revokeObjectURL(currentUrl);
            currentUrl = '';
            img.hidden = true;
            img.removeAttribute('src');
        }
        function zoom(on) {
            img.classList.toggle('enlarge',on);
            get('[data-zoom]').textContent = on ? '縮小' : '放大';
        }
        async function load(index) {
            cleanup();
            pos = index;
            zoom(false);
            const ctrl = controller = new AbortController();
            get('strong').textContent = ref.day.slice(5).replace('-','/') + ' 筆記　' + (pos + 1) + '／' + ref.ids.length;
            get('[data-prev]').disabled = pos === 0;
            get('[data-next]').disabled = pos === ref.ids.length - 1;
            get('[data-zoom]').disabled = true;
            status.textContent = '正在載入筆記…';
            try {
                const blob = await request(user, {action:'photo', classKey:ref.classKey, day:ref.day, id:ref.ids[pos], ...receipt}, ctrl.signal);
                if (ctrl.signal.aborted || active !== dlg) return;
                currentUrl = URL.createObjectURL(blob);
                img.src = currentUrl;
                await img.decode();
                if (ctrl.signal.aborted || active !== dlg) return;
                img.hidden = false;
                status.textContent = '';
                get('[data-zoom]').disabled = false;
                get('section').scrollTo(0,0);
            } catch (error) {
                if (ctrl.signal.aborted) return;
                status.textContent = error.message || '照片未載入。';
                const retry = document.createElement('button');
                retry.textContent = '重試';
                retry.onclick = () => load(pos);
                status.append(retry);
            }
        }
        get('[data-prev]').onclick = () => load(pos-1);
        get('[data-next]').onclick = () => load(pos+1);
        get('[data-close]').onclick = () => dlg.close();
        get('[data-zoom]').onclick = () => zoom(!img.classList.contains('enlarge'));
        img.onclick = get('[data-zoom]').onclick;
        dlg.onclose = () => { cleanup(); dlg.remove(); if (active === dlg) active = null; };
        active = dlg;
        dlg.showModal();
        load(pos);
    }
    function bind(auth) {
        auth.onAuthStateChanged(close);
        window.addEventListener('pagehide',close);
        document.addEventListener('click', event => {
            const btn = event.target.closest?.('button.lesson-note-open');
            if (!btn) return;
            const ref = parse(btn.dataset.notes);
            if (!ref) return;
            event.preventDefault();
            show(auth.currentUser, ref, 0, {feedbackKey: decodeURIComponent(btn.dataset.fb || ''), eventId: btn.dataset.event || ''});
        });
    }
    root.LessonNoteViewer = { courses, urlFor, parse, request, button, render, bind, show, close };
})(window);
