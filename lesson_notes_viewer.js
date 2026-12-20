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
    // JPEG 已壓縮。用 ZIP 的儲存模式直接串接 Blob，最多 24 張，每次只展開一張計算校驗碼。
    async function photoZip(entries, day, signal) {
        const [year, month, date] = day.split('-').map(Number);
        const dosDate = ((year - 1980) << 9) | (month << 5) | date;
        const table = new Uint32Array(256);
        for (let i = 0; i < table.length; i++) {
            let v = i;
            for (let bit = 0; bit < 8; bit++) v = (v >>> 1) ^ ((v & 1) ? 0xedb88320 : 0);
            table[i] = v;
        }
        const parts = [], directory = [];
        let offset = 0, directorySize = 0;
        for (const {name, blob} of entries) {
            if (signal.aborted) return;
            const bytes = new Uint8Array(await blob.arrayBuffer());
            if (signal.aborted) return;
            if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw Error('照片格式異常，請重新載入。');
            let crc = -1;
            for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];

            const filename = new TextEncoder().encode(name);
            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true);
            local.setUint16(4, 20, true);
            local.setUint16(6, 0x0800, true); // UTF-8 檔名
            local.setUint16(12, dosDate, true);
            local.setUint32(14, ~crc, true);
            local.setUint32(18, blob.size, true);
            local.setUint32(22, blob.size, true);
            local.setUint16(26, filename.length, true);
            parts.push(local, filename, blob);

            const central = new DataView(new ArrayBuffer(46));
            central.setUint32(0, 0x02014b50, true);
            central.setUint16(4, 20, true);
            new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
            central.setUint32(42, offset, true);
            directory.push(central, filename);
            offset += local.byteLength + filename.length + blob.size;
            directorySize += central.byteLength + filename.length;
        }
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, entries.length, true);
        end.setUint16(10, entries.length, true);
        end.setUint32(12, directorySize, true);
        end.setUint32(16, offset, true);
        return new Blob([...parts, ...directory, end], {type:'application/zip'});
    }
    async function collectNotes(ref, pos, current, read, progress, signal) {
        const entries = [];
        for (const [i, id] of ref.ids.entries()) {
            if (signal.aborted) return;
            progress(i + 1);
            const blob = i === pos ? current : await read(id, signal);
            if (signal.aborted) return;
            entries.push({name: photoName(ref, i), blob});
        }
        return entries;
    }
    const fileStem = ref => ref.day + '_' + ref.classKey.replace(/^115小六資優自然/,'') + '_課堂筆記';
    const photoName = (ref, pos) => fileStem(ref) + '_' + String(pos + 1).padStart(2,'0') + '.jpg';
    let active;
    function close() { if (active) active.close(); }
    function show(user, ref, start = 0, receipt = {}) {
        close();
        ref = {...ref, ids:ref.ids.slice()};
        const dlg = document.createElement('dialog');
        dlg.className = 'lesson-note-viewer';
        dlg.setAttribute('aria-label', '課堂筆記');
        dlg.innerHTML = '<header><strong></strong><div class="note-toolbar"><button type="button" data-download disabled>下載這張</button>' +
            '<button type="button" data-download-all disabled>全部下載</button></div>' +
            '<button type="button" data-close>關閉</button></header>' +
            '<div class="note-batch-info" aria-live="polite" hidden></div>' +
            '<section><div role="status"></div><img alt="課堂板書" hidden></section>' +
            '<footer><button type="button" data-prev>上一張</button><button type="button" data-zoom>放大</button>' +
            '<button type="button" data-next>下一張</button></footer><div class="note-save-help" aria-live="polite" hidden></div>';
        document.body.append(dlg);
        let pos = start, currentUrl, currentBlob, controller;
        const get = sel => dlg.querySelector(sel), img = get('img'), status = get('[role=status]');
        const download = get('[data-download]'), help = get('.note-save-help');
        const ua = navigator.userAgent || '';
        const inLine = /Line\//i.test(ua);
        const apple = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const mobile = inLine || apple || /Android/i.test(ua);
        async function savePhoto() {
            if (download.disabled || active !== dlg || !dlg.open || !currentBlob || !currentUrl || img.hidden) return;
            const source = currentUrl;
            const name = photoName(ref, pos);
            help.hidden = batchInfo.hidden = true;
            // iOS 與 LINE 使用目前已驗證、已解碼的照片，分享選單可存入相簿。取消時不再自動下載。
            if ((apple || inLine) && navigator.share && navigator.canShare && typeof File === 'function') {
                try {
                    const files = [new File([currentBlob], name, {type:'image/jpeg'})];
                    if (navigator.canShare({files})) {
                        all.disabled = download.disabled = true;
                        await navigator.share({files});
                        return;
                    }
                } catch (err) {
                    if (err?.name === 'AbortError') return;
                } finally {
                    if (source === currentUrl && active === dlg) all.disabled = download.disabled = false;
                }
            }
            if (source !== currentUrl || active !== dlg || !dlg.open) return;
            const a = document.createElement('a');
            a.download = name;
            a.href = source;
            a.hidden = true;
            dlg.append(a);
            try {
                if ('download' in a) a.click();
                if (!apple && !inLine && 'download' in a) return;
            } catch (_) { /* 內建瀏覽器可能禁止下載 */ }
            finally { a.remove(); }
            help.textContent = '若未開始下載，請長按照片選「儲存影像」，或改用手機瀏覽器開啟聯絡簿。';
            help.hidden = false;
        }
        download.onclick = savePhoto;
        const all = get('[data-download-all]'), batchInfo = get('.note-batch-info');
        all.hidden = ref.ids.length < 2;
        let bundle;
        const readPhoto = (id, signal) => request(user, {
            action:'photo', classKey:ref.classKey, day:ref.day, id, ...receipt
        }, signal);
        function batchMessage(message) {
            batchInfo.textContent = message;
            batchInfo.hidden = false;
        }
        async function saveAll() {
            if (all.disabled || all.hidden || active !== dlg || !dlg.open || !currentBlob || img.hidden) return;
            const signal = controller.signal;
            const live = () => !signal.aborted && active === dlg && dlg.open;
            all.disabled = download.disabled = true;
            help.hidden = true;
            try {
                if (!bundle) {
                    const entries = await collectNotes(ref, pos, currentBlob, readPhoto,
                        n => batchMessage('正在準備第 ' + n + '／' + ref.ids.length + ' 張…'), signal);
                    if (!live()) return;
                    batchMessage('正在打包 ' + entries.length + ' 張筆記…');
                    const zip = await photoZip(entries, ref.day, signal);
                    if (!live()) return;
                    const link = document.createElement('a');
                    link.download = fileStem(ref) + '.zip';
                    link.href = URL.createObjectURL(zip);
                    link.textContent = '下載 ZIP（' + entries.length + ' 張）';
                    bundle = {link};
                    if (mobile && navigator.share && navigator.canShare && typeof File === 'function') {
                        try {
                            const files = entries.map(({blob, name}) => new File([blob], name, {type:blob.type}));
                            if (navigator.canShare({files})) bundle.files = files;
                        } catch (_) { /* 不支援多張分享時沿用 ZIP */ }
                    }
                }
                const {link, files} = bundle;
                if (files) {
                    // 照片載入後，手機可能要求再點一次才能開啟儲存選單。
                    const ready = () => {
                        all.textContent = '儲存 ' + files.length + ' 張';
                        batchMessage('點「' + all.textContent + '」開啟儲存選單，或');
                        batchInfo.append(link);
                    };
                    if (navigator.userActivation?.isActive === false) return ready();
                    try {
                        await navigator.share({files});
                        if (live()) batchInfo.hidden = true;
                        return;
                    } catch (error) {
                        if (!live()) return;
                        if (['AbortError','NotAllowedError'].includes(error?.name)) return ready();
                    }
                }
                batchMessage(inLine ? '若未開始下載，請改用手機瀏覽器開啟聯絡簿。' : '解壓縮後即可查看所有照片。');
                batchInfo.append(link);
                link.click();
            } catch (error) {
                if (live()) batchMessage('未完成全部下載。' + (error.message || '請再試一次。'));
            } finally {
                if (live()) all.disabled = download.disabled = false;
            }
        }
        all.onclick = saveAll;
        function cleanup() {
            all.disabled = download.disabled = true;
            all.textContent = '全部下載';
            if (bundle) URL.revokeObjectURL(bundle.link.href);
            bundle = null;
            batchInfo.textContent = '';
            batchInfo.hidden = true;
            currentBlob = null;
            help.hidden = true;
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
                const blob = await readPhoto(ref.ids[pos], ctrl.signal);
                if (ctrl.signal.aborted || active !== dlg) return;
                currentUrl = URL.createObjectURL(blob);
                img.src = currentUrl;
                await img.decode();
                if (ctrl.signal.aborted || active !== dlg) return;
                img.hidden = false;
                currentBlob = blob;
                all.disabled = download.disabled = false;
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
