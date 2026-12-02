/* 七班聯絡簿附件使用獨立且只存在記憶體的 Storage 身分。 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.EbookAttachmentStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const bucket = 'sciencebear-admin-ebook-attachments-sg';
    const classes = {
        science: ['115國一自然超前班', '115國二自然超前班', '115小六資優自然週六上午班', '115小六資優自然週日下午班', '115小六資優自然週日晚上班'],
        math: ['115數學超前', '115資優數學']
    };
    const scopes = ['homework', 'student-feedback', 'student-feedback-thread', 'god-direct-message', 'god-reply'];
    function canonicalClass(subject, raw) {
        const name = String(raw || '').trim();
        if (subject === 'math' && name === '115國一數學超前班') return '115數學超前';
        if (subject === 'math' && name === '115小六資優數學班') return '115資優數學';
        return classes[subject]?.includes(name) ? name : '';
    }
    async function contentType(file) {
        const type = String(file.type || '').toLowerCase();
        const ext = (file.name || '').toLowerCase().split('.').pop();
        const images = {heic:'image/heic', heif:'image/heif', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif'};
        if (type.startsWith('image/') || images[ext]) {
            const bytes = new Uint8Array(await new Response(file.slice(0, 40)).arrayBuffer());
            const tag = String.fromCharCode(...bytes);
            if (tag.slice(4,8) === 'ftyp') {
                const brands = [tag.slice(8,12)];
                for (let i=16; i+4<=tag.length; i+=4) brands.push(tag.slice(i,i+4));
                if (brands.some(b => /^(heic|heix|hevc|hevx)$/.test(b))) return 'image/heic';
                if (brands.includes('avif') || brands.includes('avis')) return 'image/avif';
                if (brands.includes('mif1') || brands.includes('msf1')) return 'image/heif';
            }
            if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'image/jpeg';
            if (tag.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
            if (tag.startsWith('RIFF') && tag.slice(8,12)==='WEBP') return 'image/webp';
            if (tag.startsWith('GIF87a') || tag.startsWith('GIF89a')) return 'image/gif';
        }
        return type || images[ext] || 'application/octet-stream';
    }
    function create(firebase, primary) {
        const entries = new Map();
        const primaryAuth = primary.auth();
        let sequence = 0;
        let observing = false;
        function dispose(entry) {
            if (entries.get(entry.key) === entry) entries.delete(entry.key);
            if (entry.app) {
                const app = entry.app;
                entry.app = null;
                return app.delete().catch(() => {});
            }
        }
        function clearOtherUsers(uid) {
            for (const entry of entries.values()) {
                if (entry.uid !== uid) dispose(entry);
            }
        }
        async function authorize(entry, classKey, sourceStudentKey) {
            const callable = primary.functions('asia-southeast1').httpsCallable('runEbookStudentAction');
            const data = { classKey };
            if (sourceStudentKey) data.sourceStudentKey = sourceStudentKey;
            const {data: ticket} = await callable({action: 'authorizeEbookAttachmentUpload', data});
            const isCurrent = () => primaryAuth.currentUser?.uid === entry.uid && entries.get(entry.key) === entry;
            if (!isCurrent() || !ticket?.customToken || ticket.uid !== entry.uid || ticket.classKey !== classKey ||
                !Number.isFinite(ticket.expiresAt) || ticket.expiresAt <= Date.now()) {
                throw Error('附件授權已失效，請重新開啟這個班級後再試。');
            }
            if (!entry.app) {
                entry.app = firebase.initializeApp({...primary.options, storageBucket: bucket}, primary.name + '-attachments-' + (++sequence));
                await entry.app.auth().setPersistence(firebase.auth.Auth.Persistence.NONE);
            }
            if (!isCurrent()) throw Error('登入已變更，請重新選擇附件。');
            const app = entry.app;
            const signed = await app.auth().signInWithCustomToken(ticket.customToken);
            if (!isCurrent() || signed.user?.uid !== entry.uid) throw Error('附件授權與目前登入不符。');
            entry.expiresAt = ticket.expiresAt;
            return app.storage('gs://' + bucket);
        }
        async function getRef({uid, subject, className, scope, date, sourceStudentKey}, file) {
            const classKey = canonicalClass(subject, className);
            if (!classKey) return null;
            if (!uid || primaryAuth.currentUser?.uid !== uid) throw Error('登入已失效，請重新登入後再上傳附件。');
            const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(String(date || '').trim());
            const day = match && [match[1],match[2].padStart(2,'0'),match[3].padStart(2,'0')].join('-');
            const stamp = day && Date.parse(day + 'T00:00:00Z');
            if (!scopes.includes(scope) || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10) !== day) {
                throw Error('附件的課次日期無效，請重新開啟該篇聯絡簿。');
            }
            clearOtherUsers(uid);
            if (!observing) {
                observing = true;
                primaryAuth.onAuthStateChanged(() => clearOtherUsers(primaryAuth.currentUser?.uid));
            }
            const key = JSON.stringify([uid, classKey, sourceStudentKey || '']);
            let entry = entries.get(key);
            if (!entry) {
                entry = { key, uid, expiresAt: 0 };
                entries.set(key, entry);
            }
            if (!entry.pending && (!entry.storage || entry.expiresAt <= Date.now() + 5000)) {
                entry.pending = authorize(entry, classKey, sourceStudentKey)
                    .then(storage => {entry.storage = storage;})
                    .catch(err => {dispose(entry); throw err;})
                    .finally(() => {entry.pending = null;});
            }
            if (entry.pending) await entry.pending;
            if (entries.get(key) !== entry || primaryAuth.currentUser?.uid !== uid) throw Error('登入已變更，請重新選擇附件。');
            const ext = /\.[a-z0-9]{1,8}$/i.exec(file.name || '');
            const name = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('') + (ext ? ext[0].toLowerCase() : '');
            return entry.storage.ref(['uploads', 'student', uid, subject, classKey, scope, day, name].join('/'));
        }
        return {getRef};
    }
    return {create, canonicalClass, contentType};
});
