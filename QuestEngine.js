/**
- @name RXJXT-Quest-Engine
- @version 1.2.3 (Auto-Enroll Trigger, Activity Tracker & Crash Fixes)
 */
window.rxjxtQuestEngine = {
    _rxjxtIsGrinding: false,
    _rxjxtWatcher: null,
    _rxjxtCleanups: [],

    start: async function(rxjxtLog, rxjxtUpdateUI, rxjxtGetToggle, rxjxtGetMode, rxjxtApiCore) {
        // RXJXT ANTI-TAMPER CHECK
        if (!String(this.start).includes("rxjxt") || !window.rxjxtEngineRunning) {
            window.rxjxtQuestEngine = null;
            throw new Error("RXJXT_CORRUPTED");
        }

        // Purane listeners clear karein agar dobara start hua ho
        this.stop();

        try {
            delete window.$;
            let wpRequire = window.webpackChunkdiscord_app.push([[Symbol()], {}, r => r]);
            window.webpackChunkdiscord_app.pop();

            let ApplicationStreamingStore = Object.values(wpRequire.c).find(x => x?.exports?.A?.__proto__?.getStreamerActiveStreamMetadata)?.exports?.A;
            let RunningGameStore = Object.values(wpRequire.c).find(x => x?.exports?.Ay?.getRunningGames)?.exports?.Ay;
            let QuestsStore = Object.values(wpRequire.c).find(x => x?.exports?.A?.__proto__?.getQuest)?.exports?.A;
            let ChannelStore = Object.values(wpRequire.c).find(x => x?.exports?.A?.__proto__?.getAllThreadsForParent)?.exports?.A;

            let GuildChannelStore = Object.values(wpRequire.c).find(x => x?.exports?.A?.__proto__?.getSFWDefaultChannel)?.exports?.A
                ?? Object.values(wpRequire.c).find(x => x?.exports?.Ay?.getSFWDefaultChannel)?.exports?.Ay;

            let FluxDispatcher = Object.values(wpRequire.c).find(x => x?.exports?.h?.__proto__?.flushWaitQueue)?.exports?.h;
            let api = Object.values(wpRequire.c).find(x => x?.exports?.Bo?.get)?.exports?.Bo;

            const processedQuests = new Set();
            const loggedManualQuests = new Set();

            const getActiveTasks = () => {
                const mode = String(rxjxtGetMode?.() ?? "RAGE").toUpperCase();
                if (mode === "RAGE") {
                    return ["WATCH_VIDEO", "PLAY_ON_DESKTOP", "STREAM_ON_DESKTOP", "PLAY_ACTIVITY", "WATCH_VIDEO_ON_MOBILE"];
                } else {
                    return ["PLAY_ON_DESKTOP", "PLAY_ACTIVITY"];
                }
            };

            const rxjxtCheckAndStart = () => {
                if (!rxjxtGetToggle() || this._rxjxtIsGrinding) return;
                if (!QuestsStore || !api) {
                    rxjxtLog('QUEST', "Discord Core Not Ready", "warn");
                    return;
                }

                const currentTasks = getActiveTasks();
                const allActive = [...QuestsStore.quests.values()].filter(x =>
                    !processedQuests.has(x.id) &&
                    x.userStatus?.enrolledAt &&
                    !x.userStatus?.completedAt &&
                    new Date(x.config.expiresAt).getTime() > Date.now()
                );

                const quests = [];
                for (const x of allActive) {
                    const tasksObj = (x.config.taskConfig ?? x.config.taskConfigV2)?.tasks ?? {};
                    const taskKeys = Object.keys(tasksObj);

                    // Server-side interactive mini-game quests (e.g., ACHIEVEMENT_IN_ACTIVITY)
                    if (taskKeys.includes("ACHIEVEMENT_IN_ACTIVITY") && !currentTasks.some(t => taskKeys.includes(t))) {
                        if (!loggedManualQuests.has(x.id)) {
                            const target = tasksObj.ACHIEVEMENT_IN_ACTIVITY?.target ?? 1;
                            const done = x.userStatus?.progress?.ACHIEVEMENT_IN_ACTIVITY?.value ?? 0;
                            rxjxtLog('QUEST', `Manual Mini-Game Required (${done}/${target}): ${x.config.messages.questName} — Click Launch Quest to play.`, "warn");
                            loggedManualQuests.add(x.id);
                        }
                        continue;
                    }

                    if (currentTasks.find(y => taskKeys.includes(y))) {
                        quests.push(x);
                    }
                }

                let isApp = typeof DiscordNative !== "undefined";

                if (quests.length === 0) {
                    rxjxtLog('QUEST', `No auto-grindable ${rxjxtGetMode?.() ?? "active"} quests found! Waiting for new accepts...`, "warn");
                    rxjxtUpdateUI("Idle / Waiting", 100, 100, "Idle");
                    return;
                }

                this._rxjxtIsGrinding = true;
                doJob(quests, isApp);
            };

            const doJob = (questList, isApp) => {
                if (!rxjxtGetToggle()) {
                    this._rxjxtIsGrinding = false;
                    return;
                }

                const quest = questList.pop();
                if (!quest) {
                    this._rxjxtIsGrinding = false;
                    rxjxtCheckAndStart();
                    return;
                }

                const pid = Math.floor(Math.random() * 30000) + 1000;
                const questName = quest.config.messages.questName;
                const taskConfig = quest.config.taskConfig ?? quest.config.taskConfigV2;

                const currentTasks = getActiveTasks();
                const taskName = currentTasks.find(x => taskConfig.tasks[x] != null);
                const taskData = taskConfig.tasks[taskName];

                const applicationId = quest.config.application?.id ?? taskData.applications?.[0]?.id;
                const secondsNeeded = taskData.target;
                let secondsDone = quest.userStatus?.progress?.[taskName]?.value ?? 0;

                rxjxtApiCore?.setQuestName?.(questName);
                rxjxtUpdateUI(questName, secondsDone, secondsNeeded, "Grinding");

                const rxjxtFinish = async (isCompleted = true) => {
                    processedQuests.add(quest.id);
                    if (isCompleted) {
                        rxjxtLog('QUEST', `Quest completed: ${questName}`, "success");
                        rxjxtUpdateUI(questName, secondsNeeded, secondsNeeded, "Complete");
                    }
                    await new Promise(r => setTimeout(r, 2500));
                    doJob(questList, isApp);
                };

                if (taskName === "WATCH_VIDEO" || taskName === "WATCH_VIDEO_ON_MOBILE") {
                    const speed = 7;
                    let completed = false;
                    rxjxtLog('QUEST', `Spoofing video for ${questName}.`, "info");

                    let fn = async () => {
                        try {
                            while (true) {
                                if (!rxjxtGetToggle()) {
                                    this._rxjxtIsGrinding = false;
                                    return;
                                }
                                const remaining = Math.min(speed, secondsNeeded - secondsDone);
                                await new Promise(resolve => setTimeout(resolve, remaining * 1000));

                                const timestamp = secondsDone + speed;
                                const res = await api.post({
                                    url: `/quests/${quest.id}/video-progress`,
                                    body: { timestamp: Math.min(secondsNeeded, timestamp + Math.random()) }
                                });
                                completed = res?.body?.completed_at != null;
                                secondsDone = Math.min(secondsNeeded, timestamp);

                                rxjxtUpdateUI(questName, secondsDone, secondsNeeded, "Grinding");

                                if (timestamp >= secondsNeeded) break;
                            }
                            if (!completed && rxjxtGetToggle()) {
                                await api.post({
                                    url: `/quests/${quest.id}/video-progress`,
                                    body: { timestamp: secondsNeeded }
                                });
                            }
                            rxjxtFinish(true);
                        } catch (err) {
                            rxjxtLog('QUEST', `Video spoof failed for ${questName}: ${err?.body?.message ?? err.message}`, "error");
                            rxjxtFinish(false);
                        }
                    };
                    fn();
                }
                else if (taskName === "PLAY_ON_DESKTOP") {
                    if (!isApp) {
                        rxjxtLog('QUEST', `Use desktop app for ${questName}! Browser not supported.`, "error");
                        rxjxtFinish(false);
                    } else {
                        api.get({ url: `/applications/public?application_ids=${applicationId}` }).then(res => {
                            const appData = res?.body?.[0];
                            if (!appData) throw new Error("Application metadata not found");

                            const exeName = appData.executables?.find(x => x.os === "win32")?.name?.replace(">", "") ?? appData.name.replace(/[\/\\:*?"<>|]/g, "");

                            const fakeGame = {
                                cmdLine: `C:\\Program Files\\${appData.name}\\${exeName}`,
                                exeName,
                                exePath: `c:/program files/${appData.name.toLowerCase()}/${exeName}`,
                                hidden: false,
                                isLauncher: false,
                                id: applicationId,
                                name: appData.name,
                                pid: pid,
                                pidPath: [pid],
                                processName: appData.name,
                                start: Date.now(),
                            };

                            const realGames = RunningGameStore.getRunningGames();
                            const fakeGames = [fakeGame];
                            const realGetRunningGames = RunningGameStore.getRunningGames;
                            const realGetGameForPID = RunningGameStore.getGameForPID;

                            RunningGameStore.getRunningGames = () => fakeGames;
                            RunningGameStore.getGameForPID = (p) => fakeGames.find(x => x.pid === p);
                            FluxDispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", removed: realGames, added: [fakeGame], games: fakeGames });

                            const restoreGameStore = () => {
                                FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
                                RunningGameStore.getRunningGames = realGetRunningGames;
                                RunningGameStore.getGameForPID = realGetGameForPID;
                                FluxDispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", removed: [fakeGame], added: [], games: [] });
                            };

                            let fn = data => {
                                if (!rxjxtGetToggle()) {
                                    restoreGameStore();
                                    this._rxjxtIsGrinding = false;
                                    return;
                                }

                                let progress = quest.config.configVersion === 1
                                    ? data?.userStatus?.streamProgressSeconds ?? 0
                                    : Math.floor(data?.userStatus?.progress?.PLAY_ON_DESKTOP?.value ?? 0);

                                rxjxtUpdateUI(questName, progress, secondsNeeded, "Grinding");

                                if (progress >= secondsNeeded) {
                                    restoreGameStore();
                                    rxjxtFinish(true);
                                }
                            };

                            FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
                            this._rxjxtCleanups.push(restoreGameStore);
                            rxjxtLog('QUEST', `Spoofed ${appData.name}. Wait ${Math.ceil((secondsNeeded - secondsDone) / 60)} mins.`, "info");
                        }).catch(err => {
                            rxjxtLog('QUEST', `Desktop spoof failed for ${questName}: ${err?.body?.message ?? err.message}`, "error");
                            rxjxtFinish(false);
                        });
                    }
                }
                else if (taskName === "STREAM_ON_DESKTOP") {
                    if (!isApp) {
                        rxjxtLog('QUEST', `Use desktop app for ${questName}! Browser not supported.`, "error");
                        rxjxtFinish(false);
                    } else {
                        let realFunc = ApplicationStreamingStore.getStreamerActiveStreamMetadata;
                        ApplicationStreamingStore.getStreamerActiveStreamMetadata = () => ({ id: applicationId, pid, sourceName: null });

                        const restoreStreamStore = () => {
                            ApplicationStreamingStore.getStreamerActiveStreamMetadata = realFunc;
                            FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
                        };

                        let fn = data => {
                            if (!rxjxtGetToggle()) {
                                restoreStreamStore();
                                this._rxjxtIsGrinding = false;
                                return;
                            }

                            let progress = quest.config.configVersion === 1
                                ? data?.userStatus?.streamProgressSeconds ?? 0
                                : Math.floor(data?.userStatus?.progress?.STREAM_ON_DESKTOP?.value ?? 0);

                            rxjxtUpdateUI(questName, progress, secondsNeeded, "Streaming");

                            if (progress >= secondsNeeded) {
                                restoreStreamStore();
                                rxjxtFinish(true);
                            }
                        };

                        FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
                        this._rxjxtCleanups.push(restoreStreamStore);
                        rxjxtLog('QUEST', `Spoofed stream. VC requires 1+ person. Wait ${Math.ceil((secondsNeeded - secondsDone) / 60)} mins.`, "info");
                    }
                }
                else if (taskName === "PLAY_ACTIVITY") {
                    const channelId = ChannelStore.getSortedPrivateChannels()[0]?.id
                        ?? Object.values(GuildChannelStore?.getAllGuilds?.() ?? {}).find(x => x != null && x.VOCAL?.length > 0)?.VOCAL?.[0]?.channel?.id;

                    if (!channelId) {
                        rxjxtLog('QUEST', `No voice/private channel found for ${questName}!`, "error");
                        rxjxtFinish(false);
                        return;
                    }

                    const streamKey = `call:${channelId}:1`;

                    let fn = async () => {
                        rxjxtLog('QUEST', `Completing activity: ${questName}`, "info");
                        try {
                            while (true) {
                                if (!rxjxtGetToggle()) {
                                    this._rxjxtIsGrinding = false;
                                    return;
                                }
                                const res = await api.post({
                                    url: `/quests/${quest.id}/heartbeat`,
                                    body: { stream_key: streamKey, terminal: false }
                                });
                                const progress = res?.body?.progress?.PLAY_ACTIVITY?.value ?? 0;

                                rxjxtUpdateUI(questName, progress, secondsNeeded, "Syncing");

                                if (progress >= secondsNeeded) {
                                    if (rxjxtGetToggle()) {
                                        await api.post({
                                            url: `/quests/${quest.id}/heartbeat`,
                                            body: { stream_key: streamKey, terminal: true }
                                        });
                                    }
                                    break;
                                }
                                await new Promise(resolve => setTimeout(resolve, 20 * 1000));
                            }
                            rxjxtFinish(true);
                        } catch (err) {
                            rxjxtLog('QUEST', `Activity failed for ${questName}: ${err?.body?.message ?? err.message}`, "error");
                            rxjxtFinish(false);
                        }
                    };
                    fn();
                }
            };

            // AUTO-TRIGGER: Jaise hi user koi quest Accept/Launch kare, engine turant react kare
            const onQuestEvent = (event) => {
                if (!rxjxtGetToggle()) return;

                // Agar ACHIEVEMENT_IN_ACTIVITY ki live progress aayi ho toh UI update karein
                const status = event?.userStatus ?? event?.enrolledQuestUserStatus;
                const achProg = status?.progress?.ACHIEVEMENT_IN_ACTIVITY;
                if (achProg && status?.questId) {
                    const q = QuestsStore?.quests?.get(status.questId);
                    const qName = q?.config?.messages?.questName ?? "Activity Quest";
                    const target = (q?.config?.taskConfig ?? q?.config?.taskConfigV2)?.tasks?.ACHIEVEMENT_IN_ACTIVITY?.target ?? 5;
                    const val = achProg.value ?? 0;

                    if (!this._rxjxtIsGrinding) {
                        rxjxtApiCore?.setQuestName?.(qName);
                        rxjxtUpdateUI(qName, val, target, val >= target ? "Complete" : "Playing");
                    }
                    if (val >= target) {
                        rxjxtLog('QUEST', `Mini-Game Quest completed: ${qName}`, "success");
                    }
                }

                // Naya grindable quest enroll hone par bina toggle kiye start kar dein
                if (!this._rxjxtIsGrinding) {
                    setTimeout(() => rxjxtCheckAndStart(), 1200);
                }
            };

            if (FluxDispatcher) {
                FluxDispatcher.subscribe("QUESTS_ENROLL_SUCCESS", onQuestEvent);
                FluxDispatcher.subscribe("QUESTS_USER_STATUS_UPDATE", onQuestEvent);
                this._rxjxtCleanups.push(() => {
                    FluxDispatcher.unsubscribe("QUESTS_ENROLL_SUCCESS", onQuestEvent);
                    FluxDispatcher.unsubscribe("QUESTS_USER_STATUS_UPDATE", onQuestEvent);
                });
            }

            rxjxtCheckAndStart();

        } catch (err) {
            this._rxjxtIsGrinding = false;
            rxjxtLog('QUEST', "SYSTEM INITIALIZING... ERROR: " + err.message, "error");
        }
    },

    stop: function() {
        this._rxjxtIsGrinding = false;
        if (this._rxjxtWatcher) {
            clearInterval(this._rxjxtWatcher);
            this._rxjxtWatcher = null;
        }
        while (this._rxjxtCleanups.length > 0) {
            const fn = this._rxjxtCleanups.pop();
            try { fn(); } catch (_) {}
        }
    }
};
