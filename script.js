document.addEventListener("DOMContentLoaded", () => {
    const editor = document.getElementById("editor");
    const filenameInput = document.getElementById("filename");
    const lastSavedDisplay = document.getElementById("lastSaved");
    const charCountBtn = document.getElementById("charCountBtn");
    const ttrBtn = document.getElementById("ttrBtn");
    const tabBar = document.getElementById("tabBar");
    const tabBackdrop = document.getElementById("tabBackdrop");
    const tabList = document.getElementById("tabList");
    const tabsToggleBtn = document.getElementById("tabsToggleBtn");
    const newTabBtn = document.getElementById("newTabBtn");

    const TABS_KEY = "noter_tabs";
    const ACTIVE_TAB_KEY = "noter_active_tab";
    const TABS_OPEN_KEY = "noter_tabs_open";

    let timer, saveTimer;
    let isFilenameManual = false;
    let showWords = false;
    let tabs = [];
    let activeTabId = null;

    function createTabData({ content = "", filename = "", isFilenameManual = false, scrollTop = 0 } = {}) {
        return {
            id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            content,
            filename,
            isFilenameManual,
            scrollTop,
        };
    }

    function getActiveTab() {
        return tabs.find((t) => t.id === activeTabId) || tabs[0];
    }

    function getTabDisplayName(tab) {
        if (tab.isFilenameManual) {
            return tab.filename || "Untitled";
        }
        const firstLine = tab.content.trim().split("\n")[0].substring(0, 25);
        return firstLine || "Untitled";
    }

    function persistTabs() {
        localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
        localStorage.setItem(ACTIVE_TAB_KEY, activeTabId);
    }

    function syncActiveTabFromEditor() {
        const active = getActiveTab();
        if (!active) return;
        active.content = editor.value;
        active.isFilenameManual = isFilenameManual;
        active.filename = isFilenameManual ? filenameInput.value : "";
        active.scrollTop = editor.scrollTop;
    }

    // Load saved tabs from localStorage (migrating legacy single-tab keys if present)
    function initTabs() {
        try {
            const raw = localStorage.getItem(TABS_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            if (Array.isArray(parsed) && parsed.length > 0) {
                tabs = parsed;
            }
        } catch {
            tabs = [];
        }

        if (tabs.length === 0) {
            const legacyContent = localStorage.getItem("current_tab_content") || "";
            const legacyFilename = localStorage.getItem("current_tab_filename") || "";
            tabs = [
                createTabData({
                    content: legacyContent,
                    filename: legacyFilename,
                    isFilenameManual: Boolean(legacyFilename),
                }),
            ];
            localStorage.removeItem("current_tab_content");
            localStorage.removeItem("current_tab_filename");
        }

        const savedActive = localStorage.getItem(ACTIVE_TAB_KEY);
        activeTabId = tabs.some((t) => t.id === savedActive) ? savedActive : tabs[0].id;
        persistTabs();
        loadTabIntoEditor(getActiveTab());
        renderTabs();
    }

    function loadTabIntoEditor(tab) {
        editor.value = tab.content || "";
        isFilenameManual = Boolean(tab.isFilenameManual);
        if (isFilenameManual) {
            filenameInput.value = tab.filename || "";
        } else {
            updateFilename();
        }
        clearTimeout(saveTimer);
        lastSavedDisplay.dataset.saving = "false";
        lastSavedDisplay.dataset.saved = String(Boolean(tab.content || tab.isFilenameManual));
        updateStats();
        requestAnimationFrame(() => {
            editor.scrollTop = tab.scrollTop || 0;
            updateScrollThumb();
        });
    }

    function renderTabs() {
        tabList.innerHTML = "";
        tabs.forEach((tab) => {
            const li = document.createElement("li");
            li.className = "tab-item";
            li.dataset.tabId = tab.id;
            li.dataset.active = String(tab.id === activeTabId);

            const selectBtn = document.createElement("button");
            selectBtn.type = "button";
            selectBtn.className =
                "flex-1 min-w-0 flex items-center bg-transparent border-0 p-0 text-left text-inherit cursor-pointer focus:outline-none";
            selectBtn.title = getTabDisplayName(tab);

            const label = document.createElement("span");
            label.className = "tab-label";
            label.textContent = getTabDisplayName(tab);
            selectBtn.appendChild(label);

            selectBtn.addEventListener("click", () => switchTab(tab.id));
            selectBtn.addEventListener("auxclick", (e) => {
                if (e.button === 1) {
                    e.preventDefault();
                    closeTab(tab.id);
                }
            });

            const closeBtn = document.createElement("button");
            closeBtn.type = "button";
            closeBtn.className = "tab-close focus:outline-none";
            closeBtn.textContent = "×";
            closeBtn.setAttribute("aria-label", `Close ${getTabDisplayName(tab)}`);
            closeBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                closeTab(tab.id);
            });

            li.appendChild(selectBtn);
            li.appendChild(closeBtn);
            tabList.appendChild(li);
        });
    }

    function updateActiveTabLabel() {
        const active = getActiveTab();
        if (!active) return;
        const activeLi = tabList.querySelector(`[data-tab-id="${active.id}"]`);
        if (!activeLi) return;
        const name = getTabDisplayName(active);
        const label = activeLi.querySelector(".tab-label");
        if (label) label.textContent = name;
        const selectBtn = activeLi.querySelector("button");
        if (selectBtn) selectBtn.title = name;
    }

    function switchTab(id) {
        if (id === activeTabId) {
            if (window.innerWidth < 1120) setTabBarOpen(false, false);
            editor.focus();
            return;
        }
        saveContent(true);
        activeTabId = id;
        persistTabs();
        loadTabIntoEditor(getActiveTab());
        renderTabs();
        if (window.innerWidth < 1120) setTabBarOpen(false, false);
        editor.focus();
    }

    function closeTab(id) {
        const idx = tabs.findIndex((t) => t.id === id);
        if (idx === -1) return;

        if (tabs.length === 1) {
            const fresh = createTabData();
            tabs = [fresh];
            activeTabId = fresh.id;
            persistTabs();
            loadTabIntoEditor(fresh);
            renderTabs();
            editor.focus();
            return;
        }

        const closingActive = id === activeTabId;
        if (closingActive) {
            const nextTab = tabs[idx + 1] || tabs[idx - 1];
            activeTabId = nextTab.id;
        }
        tabs.splice(idx, 1);
        persistTabs();
        if (closingActive) {
            loadTabIntoEditor(getActiveTab());
        }
        renderTabs();
        if (closingActive) editor.focus();
    }

    // Count words in the editor (0 for empty content)
    function countWords() {
        return editor.value.trim().split(/\s+/).filter(Boolean).length;
    }

    // Format reading time as M'SS", prefixing hours only when over 60 minutes
    function formatTtr(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;
        const time = `${minutes}'${String(secs).padStart(2, "0")}"`;
        return hours > 0 ? `${hours}h ${time}` : time;
    }

    // Refresh the footer stats (char/word counter and time to read)
    function updateStats() {
        const words = countWords();
        const chars = editor.value.length;
        charCountBtn.textContent = showWords
            ? `${words} ${words === 1 ? "word" : "words"}`
            : `${chars} ${chars === 1 ? "char" : "chars"}`;
        ttrBtn.textContent = formatTtr(Math.round((words / 200) * 60));
    }

    // Save content to localStorage and show the "saving" status
    function saveContent(silent = false) {
        clearTimeout(timer); // Cancel any pending auto-save, this one covers it
        syncActiveTabFromEditor();
        persistTabs();
        lastSavedDisplay.dataset.saved = "true";
        if (!silent) showSavingStatus();
    }

    // Show saving icon for 1 second, then keep the persistent saved icon
    function showSavingStatus() {
        lastSavedDisplay.dataset.saving = "true";

        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            lastSavedDisplay.dataset.saving = "false";
        }, 1000);
    }

    // Auto-save function triggered by user input
    function autoSave() {
        clearTimeout(timer);
        lastSavedDisplay.dataset.saved = "false";
        timer = setTimeout(function () {
            saveContent();
        }, 1000);  // Save after 1 second of inactivity
    }

    // Update filename if not manually set
    function updateFilename() {
        if (!isFilenameManual) {
            const content = editor.value.trim();
            const firstLine = content.split("\n")[0].substring(0, 25) || "Untitled";
            filenameInput.value = firstLine;
        }
    }

    // Download file with the current filename
    function downloadFile() {
        saveContent(); // Save first, then download
        const blob = new Blob([editor.value], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filenameInput.value || "untitled.txt";
        a.click();
        URL.revokeObjectURL(url);
    }

    // Open one or more .txt files into tabs
    function openFile() {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = ".txt";
        fileInput.multiple = true;
        fileInput.onchange = function (event) {
            const files = Array.from(event.target.files || []);
            if (files.length === 0) return;

            files.forEach((file, index) => {
                const reader = new FileReader();
                reader.onload = function (e) {
                    const name = file.name.replace(/\.txt$/i, "").substring(0, 50);
                    const isCurrentEmpty =
                        index === 0 && editor.value === "" && !isFilenameManual;

                    if (isCurrentEmpty) {
                        editor.value = e.target.result;
                        filenameInput.value = name;
                        isFilenameManual = true;
                        updateStats();
                        saveContent();
                        renderTabs();
                    } else {
                        saveContent(true);
                        const newTab = createTabData({
                            content: e.target.result,
                            filename: name,
                            isFilenameManual: true,
                        });
                        tabs.push(newTab);
                        activeTabId = newTab.id;
                        persistTabs();
                        loadTabIntoEditor(newTab);
                        renderTabs();
                        showSavingStatus();
                    }
                };
                reader.readAsText(file);
            });
        };
        fileInput.click();
    }

    function newFile() {
        saveContent(true);
        const tab = createTabData();
        tabs.push(tab);
        activeTabId = tab.id;
        persistTabs();
        loadTabIntoEditor(tab);
        renderTabs();
        if (window.innerWidth < 1120) setTabBarOpen(false, false);
        editor.focus();
    }

    // Custom thin overlay scrollbar, only visible while scrolling
    const scrollThumb = document.getElementById("scrollThumb");
    let scrollTimer;

    function updateScrollThumb() {
        const { scrollTop, scrollHeight, clientHeight } = editor;
        if (scrollHeight <= clientHeight) {
            scrollThumb.style.opacity = "0";
            return;
        }
        const thumbHeight = Math.max((clientHeight / scrollHeight) * clientHeight, 24);
        const thumbTop = (scrollTop / (scrollHeight - clientHeight)) * (clientHeight - thumbHeight);
        scrollThumb.style.height = `${thumbHeight}px`;
        scrollThumb.style.top = `${thumbTop}px`;
    }

    function showScrollThumb() {
        updateScrollThumb();
        scrollThumb.classList.add("visible");
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
            scrollThumb.classList.remove("visible");
        }, 800);
    }

    editor.addEventListener("scroll", showScrollThumb);

    // Keep the caret line inside the clear area, outside the fade zones behind the bars
    const caretMirror = document.createElement("div");
    const mirrorProps = [
        "boxSizing", "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing",
        "lineHeight", "wordSpacing", "textIndent", "tabSize", "paddingLeft", "paddingRight",
        "borderLeftWidth", "borderRightWidth", "borderLeftStyle", "borderRightStyle",
    ];
    let caretFrame;

    function keepCaretVisible() {
        cancelAnimationFrame(caretFrame);
        caretFrame = requestAnimationFrame(() => {
            if (document.activeElement !== editor || editor.selectionStart !== editor.selectionEnd) return;

            const cs = getComputedStyle(editor);
            const padTop = parseFloat(cs.paddingTop) || 0;
            const padBottom = parseFloat(cs.paddingBottom) || 0;
            const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;

            // Measure where the caret sits using an off-screen copy of the text
            caretMirror.style.cssText =
                "position:fixed;visibility:hidden;pointer-events:none;top:0;left:-9999px;white-space:pre-wrap;overflow-wrap:break-word;";
            mirrorProps.forEach((prop) => (caretMirror.style[prop] = cs[prop]));
            caretMirror.style.width = `${editor.clientWidth}px`;
            caretMirror.textContent = editor.value.substring(0, editor.selectionStart);
            const marker = document.createElement("span");
            marker.textContent = "\u200b";
            caretMirror.appendChild(marker);
            document.body.appendChild(caretMirror);
            const caretTop = padTop + marker.offsetTop;
            document.body.removeChild(caretMirror);

            const caretBottom = caretTop + lineHeight;
            const visibleTop = editor.scrollTop + padTop;
            const visibleBottom = editor.scrollTop + editor.clientHeight - padBottom;

            if (caretBottom > visibleBottom) {
                editor.scrollTop += caretBottom - visibleBottom;
            } else if (caretTop < visibleTop) {
                editor.scrollTop -= visibleTop - caretTop;
            }
        });
    }

    ["input", "keyup", "click"].forEach((evt) => editor.addEventListener(evt, keepCaretVisible));
    document.addEventListener("selectionchange", keepCaretVisible);

    // TAB support
    editor.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            const start = e.target.selectionStart;
            const end = e.target.selectionEnd;
            e.target.value = e.target.value.substring(0, start) + '\t' + e.target.value.substring(end);
            e.target.selectionStart = e.target.selectionEnd = start + 1;
        }
    });

    // Attach event listener to the editor for user input
    editor.addEventListener("input", () => {
        autoSave();
        updateFilename();
        syncActiveTabFromEditor();
        updateActiveTabLabel();
        updateStats();
    });

    // Detect manual filename changes
    filenameInput.addEventListener("input", () => {
        isFilenameManual = true;
        syncActiveTabFromEditor();
        updateActiveTabLabel();
        autoSave();
    });

    // Event listeners for the buttons
    document.getElementById("tabLoadBtn").addEventListener("click", openFile);
    document.getElementById("tabDownloadBtn").addEventListener("click", downloadFile);
    newTabBtn.addEventListener("click", newFile);

    // Collapsible tab bar at any screen width
    let wasWide = window.innerWidth >= 1120;

    function setTabBarOpen(open, savePref = true) {
        const next = Boolean(open);
        const isWide = window.innerWidth >= 1120;
        tabBar.dataset.open = String(next);
        tabBackdrop.dataset.open = String(next && !isWide);
        tabBar.inert = !next;
        tabsToggleBtn.setAttribute("aria-expanded", String(next));
        if (savePref && isWide) {
            localStorage.setItem(TABS_OPEN_KEY, String(next));
        }
    }

    tabsToggleBtn.addEventListener("click", () => {
        setTabBarOpen(tabBar.dataset.open !== "true");
    });

    tabBackdrop.addEventListener("click", () => setTabBarOpen(false, false));
    window.addEventListener("resize", () => {
        const isWide = window.innerWidth >= 1120;
        if (isWide !== wasWide) {
            wasWide = isWide;
            if (isWide) {
                setTabBarOpen(localStorage.getItem(TABS_OPEN_KEY) !== "false", false);
            } else {
                setTabBarOpen(false, false);
            }
        }
    });

    // Flush pending edits if the page is closed
    window.addEventListener("pagehide", () => saveContent(true));

    // Footer stats toggles
    charCountBtn.addEventListener("click", () => {
        showWords = !showWords;
        updateStats();
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && window.innerWidth < 1120) {
            setTabBarOpen(false, false);
        }
    });

    initTabs();
    setTabBarOpen(
        window.innerWidth >= 1120 ? localStorage.getItem(TABS_OPEN_KEY) !== "false" : false,
        false
    );

});