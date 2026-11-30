using BepInEx;
using BepInEx.Logging;
using BepInEx.Unity.IL2CPP;
using UnityEngine;

namespace FmBojwagwan.Bridge;

/// <summary>
/// FManager(옛 이름 FM 보좌관) 앱과 게임을 잇는 다리. 게임 안에서 UI를 읽어, 이 PC 안에서만 열리는 주소(127.0.0.1)로 앱에 알려 준다.
/// </summary>
[BepInPlugin(Id, "FM Bojwagwan Bridge", Version)]
public class Plugin : BasePlugin
{
    public const string Id = "fm.bojwagwan.bridge";
    public const string Version = "0.14.1";

    internal static ManualLogSource Logger = null!;

    public override void Load()
    {
        Logger = Log;
        try
        {
            BridgeFiles.Prepare();
            Server.Start();
            AddComponent<BridgeBehaviour>();
            Log.LogInfo($"FM Bojwagwan Bridge {Version} ready on {Server.Host}:{Server.Port}" + (Server.DevEndpoints ? " (dev endpoints on)" : ""));
        }
        catch (Exception error)
        {
            Log.LogError($"FM Bojwagwan Bridge failed to start: {error}");
        }
    }
}

/// <summary>게임의 매 프레임에 불린다. 게임 UI는 이 스레드에서만 만질 수 있다.</summary>
public class BridgeBehaviour : MonoBehaviour
{
    public BridgeBehaviour(IntPtr pointer) : base(pointer) { }

    public void Update()
    {
        MainThread.Pump();
        TalkBox.Tick();
        MatchCards.Tick();
        RatingsRecorder.Tick();
        LiveState.Tick();
#if DEV_ENDPOINTS
        // 조사용 화면 기록(처음 보는 화면, 골, F10마다 화면 구조 전체를 파일로 남긴다)은 개발용 빌드에서만 돈다.
        // 일반 배포본에서는 쓰는 곳이 없는데 2초마다 화면을 훑고 화면마다 1MB 안팎의 글을 화면 스레드에서 써서 게임이 느려졌다(0.14.1)
        Watcher.Tick();
#endif
    }
}
