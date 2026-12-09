import { AppColors, AppRadius, AppSpacing } from '../../theme/AppTheme';
import { BirdCrop } from '../../services/IdentificationPhoto';
import { PageHeaderView } from './PageHeaderView';
import { AppButton } from '../common/AppButton';

@Component
export struct IdentificationPrepareView {
  @Prop preview: string;
  @Prop aspect: number;
  @Prop errorText: string;
  @Prop busy: boolean;
  @Link crop: BirdCrop;
  @Link region: string;
  @Link date: string;
  onBack: () => void = () => {};
  onSubmit: () => void = () => {};
  onReload: () => void = () => {};
  @State widthVp: number = 1;
  private dragStart: BirdCrop = new BirdCrop();

  private photoWidth(): number { return Math.min(this.widthVp, 300 * this.aspect); }
  private photoHeight(): number { return this.photoWidth() / this.aspect; }
  private clamp(n: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, n)); }
  private drag(event: GestureEvent, horizontal: number, vertical: number): void {
    const rect = this.dragStart;
    const dx = event.offsetX / this.photoWidth();
    const dy = event.offsetY / this.photoHeight();
    if (horizontal === 0) {
      const x = this.clamp(dx, -rect.left, 1 - rect.right);
      const y = this.clamp(dy, -rect.top, 1 - rect.bottom);
      this.crop = new BirdCrop(rect.left + x, rect.top + y, rect.right + x, rect.bottom + y);
    } else {
      this.crop = new BirdCrop(horizontal < 0 ? this.clamp(rect.left + dx, 0, rect.right - 0.08) : rect.left,
        vertical < 0 ? this.clamp(rect.top + dy, 0, rect.bottom - 0.08) : rect.top,
        horizontal > 0 ? this.clamp(rect.right + dx, rect.left + 0.08, 1) : rect.right,
        vertical > 0 ? this.clamp(rect.bottom + dy, rect.top + 0.08, 1) : rect.bottom);
    }
  }
  @Builder Handle(h: number, v: number) {
    Circle().width(18).height(18).fill(Color.White).stroke('#276047').strokeWidth(2)
      .position({ x: (h < 0 ? this.crop.left : this.crop.right) * this.photoWidth() - 9,
        y: (v < 0 ? this.crop.top : this.crop.bottom) * this.photoHeight() - 9 })
      .responseRegion({ x: -9, y: -9, width: 36, height: 36 })
      .gesture(PanGesture({ distance: 1 }).onActionStart(() => { this.dragStart = this.crop })
        .onActionUpdate((e: GestureEvent) => this.drag(e, h, v)))
  }
  private pickDate(): void {
    this.getUIContext().showDatePickerDialog({
      selected: this.date ? new Date(this.date + 'T12:00:00') : new Date(), end: new Date(),
      onDateAccept: (value: Date) => {
        this.date = value.getFullYear() + '-' + (value.getMonth() + 1).toString().padStart(2, '0') + '-' + value.getDate().toString().padStart(2, '0');
      }
    });
  }
  private isCropped(): boolean {
    return this.crop.left > 0 || this.crop.top > 0 || this.crop.right < 1 || this.crop.bottom < 1;
  }

  @Builder Mode(label: string, cropMode: boolean) {
    Button(label, { type: ButtonType.Normal }).layoutWeight(1).height(44)
      .fontSize(14).fontWeight(FontWeight.Medium)
      .fontColor(this.isCropped() === cropMode ? AppColors.primary : AppColors.textSecondary)
      .backgroundColor(this.isCropped() === cropMode ? AppColors.surface : AppColors.transparent)
      .borderRadius(7).accessibilityText(label + (this.isCropped() === cropMode ? '，已选' : ''))
      .onClick(() => {
        if (this.isCropped() !== cropMode) this.crop = cropMode ? new BirdCrop(0.2, 0.2, 0.8, 0.8) : new BirdCrop();
      })
  }

  build() {
    Column() {
      PageHeaderView({ title: '准备识别', onBack: () => this.onBack() })
      Scroll() {
        Column({ space: 12 }) {
          Stack() {
            Stack({ alignContent: Alignment.TopStart }) {
              if (this.preview.length > 0) {
                Image(this.preview).width('100%').height('100%').objectFit(ImageFit.Fill)
                if (this.crop.left > 0 || this.crop.top > 0 || this.crop.right < 1 || this.crop.bottom < 1) {
                  Stack().width((this.crop.right - this.crop.left) * this.photoWidth())
                    .height((this.crop.bottom - this.crop.top) * this.photoHeight()).border({ width: 2, color: Color.White })
                    .position({ x: this.crop.left * this.photoWidth(), y: this.crop.top * this.photoHeight() })
                    .gesture(PanGesture({ distance: 1 }).onActionStart(() => { this.dragStart = this.crop })
                      .onActionUpdate((e: GestureEvent) => this.drag(e, 0, 0)))
                  this.Handle(-1, -1)
                  this.Handle(1, -1)
                  this.Handle(-1, 1)
                  this.Handle(1, 1)
                }
              } else if (!this.errorText) { LoadingProgress().width(32).height(32) }
            }.width(this.photoWidth()).height(this.photoHeight())
          }.width('100%').height(300).backgroundColor(AppColors.imageCanvas).borderRadius(AppRadius.image).clip(true)
            .onAreaChange((_previous: Area, area: Area) => { this.widthVp = Number(area.width) })
          Row({ space: 4 }) {
            this.Mode('使用整图', false)
            this.Mode('框选鸟体', true)
          }.width('100%').padding(3).backgroundColor(AppColors.primarySoft).borderRadius(10)
            .enabled(!!this.preview && !this.busy)
          Column() {
            Row() {
              Text('拍摄信息').fontSize(16).fontWeight(FontWeight.Medium).fontColor(AppColors.text)
              Blank()
              Text('选填').fontSize(12).fontColor(AppColors.textSecondary)
            }.width('100%').margin({ bottom: 6 })
            Row({ space: 12 }) {
              Text('地点').fontSize(14).fontColor(AppColors.text)
              TextInput({ text: this.region, placeholder: '输入省份或城市' }).layoutWeight(1)
                .height(46).fontSize(14).textAlign(TextAlign.End).backgroundColor(AppColors.transparent)
                .padding(0).maxLength(40).onChange((value: string) => { this.region = value })
            }.width('100%')
            Divider().color(AppColors.border)
            Row({ space: 10 }) {
              Text('日期').fontSize(14).fontColor(AppColors.text)
              Button(this.date || '选择日期  ›', { type: ButtonType.Normal }).layoutWeight(1)
                .height(46).align(Alignment.End).fontSize(14).fontColor(AppColors.primary)
                .backgroundColor(AppColors.transparent).onClick(() => this.pickDate())
              if (this.date) {
                Button('清除').height(44).fontSize(12).fontColor(AppColors.textSecondary)
                  .backgroundColor(AppColors.transparent).onClick(() => { this.date = '' })
              }
            }.width('100%')
          }.width('100%').padding({ left: 16, right: 16, top: 14, bottom: 4 })
            .backgroundColor(AppColors.surface).border({ width: 1, color: AppColors.border }).borderRadius(AppRadius.card)
          if (this.errorText) {
            Text(this.errorText).fontColor('#A03432')
            if (!this.preview) { Button('重新读取照片').fontColor(AppColors.primary).backgroundColor(AppColors.primarySoft).onClick(() => this.onReload()) }
          }
        }.width('100%').padding(AppSpacing.md)
      }.layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
      Column() {
        AppButton({ label: '开始识别', isEnabled: !!this.preview && !this.busy, loading: this.busy, onPress: () => this.onSubmit() })
      }.width('100%').padding({ left: 16, right: 16, top: 8, bottom: 12 }).backgroundColor(AppColors.surface)
    }.width('100%').height('100%').backgroundColor(AppColors.page)
  }
}
