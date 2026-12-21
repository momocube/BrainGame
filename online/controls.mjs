export function performControl(engine, stageReadyClients, body) {
  switch (body.action) {
    case 'station-check':
      engine.assertCanStartSession();stationCheck=createStationCheck(zones,body.count);touchDiagnostics.reset();idleInput.reset();engine.phaseRevision++;publish();break;
    case 'stop-station-check':
      stationCheck=null;touchDiagnostics.reset();idleInput.reset();engine.phaseRevision++;publish();break;
    case 'recover-session':
      engine.assertCanStartSession();
      if(!pendingSession||!stageReadyClients().length)throw new Error('請先開啟遊戲畫面，並確認有可接回的場次');
      engine.restoreSession(pendingSession);clearPending();publish();break;
    case 'start-session':
      engine.assertCanStartSession();
      if (!stageReadyClients().length) throw new Error('遊戲畫面尚未完成繪製，無法開始場次。');
      if (body.openingMode !== undefined && !['full', 'skip'].includes(body.openingMode)) throw new Error('未知開場方式');
      engine.startSession({ opening: body.openingMode !== 'skip' });clearPending();
      break;
    case 'pause': engine.pause('工作人員暫停'); break;
    case 'resume':
      if (!stageReadyClients().length) throw new Error('遊戲畫面尚未完成繪製或回報逾時，無法繼續場次。');
      engine.resume();
      break;
    case 'end-session': engine.endSession(); break;
    case 'return-to-standby': engine.returnToStandby(); break;
    case 'cancel-round': engine.cancelRound(); break;
    case 'restart-round': engine.restartRound(); break;
    case 'return-to-lobby':
      if (['paused', 'resume_countdown'].includes(engine.state.phase)) {
        if (!stageReadyClients().length) throw new Error('遊戲畫面尚未完成繪製或回報逾時，無法回到大廳。');
      }
      engine.returnToLobby();
      break;
    case 'confirm-game-selection': engine.confirmGameSelection(); break;
    case 'start-after-tutorial': engine.startAfterTutorial(); break;
    case 'select-game': engine.selectGame(body.gameId); break;
    case 'select-random-game': engine.selectRandomGame(); break;
    case 'join-zone': engine.joinFromZone(body.zoneId); break;
    case 'ready-zone': engine.setReady(body.zoneId); break;
    default: throw new Error(`未知控制操作：${String(body.action)}`);
  }
}
