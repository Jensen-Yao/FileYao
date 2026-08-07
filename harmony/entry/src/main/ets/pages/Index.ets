import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { webview } from '@kit.ArkWeb';

const LOG_DOMAIN = 0x0000;
const LOG_TAG = 'FileYao';
const START_URL = 'https://fileyao.jenseny.cn/?shell=harmony';

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController('FileYaoWeb');
  private context?: common.UIAbilityContext;
  @State private loading: boolean = true;

  aboutToAppear(): void {
    this.context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    try {
      webview.WebviewController.initializeWebEngine();
    } catch (error) {
      hilog.error(LOG_DOMAIN, LOG_TAG, 'ArkWeb initialization failed: %{public}s', JSON.stringify(error));
    }
  }

  private openDownload(url: string): void {
    if (!this.context) return;
    void this.context.openLink(url).catch((error: Object) => {
      hilog.error(LOG_DOMAIN, LOG_TAG, 'Could not open download link: %{public}s', JSON.stringify(error));
    });
  }

  private async requestCameraPermission(request: PermissionRequest): Promise<void> {
    if (!this.context) {
      request.deny();
      return;
    }
    try {
      const manager = abilityAccessCtrl.createAtManager();
      const permissions: Permissions[] = ['ohos.permission.CAMERA'];
      const result = await manager.requestPermissionsFromUser(this.context, permissions);
      if (result.authResults.length > 0 && result.authResults[0] === 0) {
        request.grant(['TYPE_VIDEO_CAPTURE']);
      } else {
        request.deny();
      }
    } catch (error) {
      request.deny();
      hilog.error(LOG_DOMAIN, LOG_TAG, 'Camera permission request failed: %{public}s', JSON.stringify(error));
    }
  }

  build() {
    Stack() {
      Web({ src: START_URL, controller: this.controller })
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .onlineImageAccess(true)
        .onPageEnd(() => {
          this.loading = false;
        })
        .onErrorReceive((event) => {
          this.loading = false;
          hilog.error(LOG_DOMAIN, LOG_TAG, 'FileYao web error: %{public}s', event.error.getErrorInfo());
        })
        .onPermissionRequest((event) => {
          const resources = event.request.getAccessibleResource();
          if (resources.indexOf('TYPE_VIDEO_CAPTURE') >= 0) {
            void this.requestCameraPermission(event.request);
          } else {
            event.request.deny();
          }
        })
        .onShowFileSelector(() => false)
        .onDownloadStart((event) => {
          this.openDownload(event.url);
        })
        .width('100%')
        .height('100%')

      if (this.loading) {
        Column({ space: 8 }) {
          Text('FileYao')
            .fontSize(22)
            .fontWeight(FontWeight.Medium)
            .fontColor('#172120')
          Text('正在加载传输页面')
            .fontSize(14)
            .fontColor('#71807D')
        }
        .padding(24)
        .borderRadius(16)
        .backgroundColor('#FFFFFF')
        .shadow({ radius: 24, color: '#202b2818', offsetY: 8 })
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#F5F7F7')
  }
}
