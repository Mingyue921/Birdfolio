import { guideCover } from '../../data/GuideCovers';
import { BirdSpecies } from '../../models/BirdModels';

const WHITE = '#FFFFFF';
const INK = '#1C241F';
const MUTED = '#5E6861';
const BORDER = '#DDE3DC';
const GREEN = '#2F6B4F';
const GREEN_SOFT = '#EBF3EE';
const SERIF = 'serif';

@Component
export struct GuideView {
  @Link keyword: string;
  @Link mode: string;
  @Link family: string;
  @Prop families: string[];
  @Prop species: BirdSpecies[];
  @State displayLimit: number = 30;
  @Prop speciesFrequencies: number[];
  @Prop catalogCount: number;
  @Prop recordedSpeciesCount: number;
  @Prop loading: boolean;
  @Prop message: string;
  @BuilderParam onSearchOnline: (keyword: string) => void;
  @BuilderParam onModeChange: (mode: string) => void;
  @BuilderParam onSelectSpecies: (id: string) => void;

  @Builder Metric(label: string, count: number) {
    Column({ space: 4 }) {
      Text(label).fontSize(13).fontColor(MUTED)
      Row({ space: 4 }) {
        Text(count.toLocaleString('en-US'))
          .fontFamily(SERIF).fontWeight(FontWeight.Medium).fontColor(GREEN)
          .maxFontSize(27).minFontSize(14).maxLines(1).flexShrink(1)
        Text('种').fontSize(12).fontColor(MUTED).flexShrink(0)
      }.alignItems(VerticalAlign.Bottom).width('100%')
    }
    .alignItems(HorizontalAlign.Start).layoutWeight(1)
    .padding({ left: 14, right: 14, top: 10, bottom: 10 })
    .backgroundColor(WHITE).border({ width: 1, color: BORDER }).borderRadius(8)
  }

  @Builder ModeChip(title: string) {
    Text(title)
      .fontSize(13)
      .fontColor(this.mode === title ? GREEN : MUTED)
      .padding({ left: 12, right: 12, top: 8, bottom: 8 })
      .backgroundColor(this.mode === title ? GREEN_SOFT : WHITE)
      .border({ width: 1, color: this.mode === title ? GREEN : BORDER })
      .borderRadius(18)
      .onClick(() => { this.displayLimit = 30; this.mode = title; this.onModeChange(title) })
  }

  build() {
    Scroll() {
      Column({ space: 14 }) {
        Column({ space: 3 }) {
          Text('鸟类图鉴').fontFamily(SERIF).fontSize(24).fontWeight(FontWeight.Medium).fontColor(INK)
          Text('Aves Handbook · 认识身边的有翼邻居').fontSize(13).fontColor(MUTED).maxLines(2)
        }.alignItems(HorizontalAlign.Start).width('100%')

        Row({ space: 10 }) {
          this.Metric('图鉴收录', this.catalogCount)
          this.Metric('已记录鸟种', this.recordedSpeciesCount)
        }.width('100%')
        Row({ space: 8 }) {
          TextInput({ text: this.keyword, placeholder: '搜索中文名、别名或学名' })
            .layoutWeight(1)
            .height(48)
            .fontSize(15)
            .fontColor(INK)
            .backgroundColor(WHITE)
            .border({ width: 1, color: BORDER })
            .borderRadius(8)
            .onChange((value: string) => { this.keyword = value; this.displayLimit = 30 })
          Button('GBIF 补充').height(48).fontSize(13).backgroundColor(GREEN).borderRadius(8).onClick(() => this.onSearchOnline(this.keyword))
        }
        Text(this.loading ? '正在从 GBIF 补充在线资料…' : this.message)
          .fontSize(11)
          .fontColor(this.message.startsWith('GBIF 在线') ? GREEN : MUTED)
          .width('100%')
        Scroll() {
          Row({ space: 8 }) {
            this.ModeChip('常见鸟精选')
            this.ModeChip('全部鸟种')
            this.ModeChip('我见过的')
          }
        }.scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off)

        if (this.mode === '全部鸟种' && !this.keyword.trim()) {
          Select(['全部科'].concat(this.families).map((f: string): SelectOption => ({ value: f })))
            .value(this.family || '全部科').onSelect((index: number) => {
              this.family = index > 0 ? this.families[index - 1] : ''; this.displayLimit = 30;
            })
        }
        if (!this.loading && this.keyword.trim() && this.species.length === 0) {
          Text('没有匹配项，可尝试学名或其他中文名').fontSize(14).fontColor(MUTED)
        }
        ForEach(this.species.slice(0, this.displayLimit), (item: BirdSpecies, index: number) => {
          Row({ space: 13 }) {
            if (guideCover(item.id)) { Image(guideCover(item.id)).width(80).height(80).objectFit(ImageFit.Cover).borderRadius(6) }
              Column({ space: 3 }) {
              Text(item.name).fontFamily(SERIF).fontSize(18).fontWeight(FontWeight.Medium).fontColor(INK)
              if (item.scientificName !== item.name) { Text(item.scientificName).fontFamily(SERIF).fontSize(12).fontStyle(FontStyle.Italic).fontColor(MUTED) }
              Text([item.category, item.regions[0]].filter((part: string) => !!part).join(' · ')).fontSize(13).fontColor(MUTED)
              Text((this.speciesFrequencies[index] || 0) > 0 ? '✓ 已记录 ' + this.speciesFrequencies[index].toString() + ' 次' : '○ 尚未记录').fontSize(12).fontColor(GREEN)
              if (guideCover(item.id) && item.imageCreator !== undefined && item.imageCreator.length > 0) {
                Text('图片：' + item.imageCreator + ' · ' + item.imageLicense).fontSize(9).fontColor(MUTED).maxLines(1)
              }
            }.alignItems(HorizontalAlign.Start).layoutWeight(1)
            Text('›').fontSize(22).fontColor(MUTED)
          }
          .padding(12)
          .backgroundColor(WHITE)
          .border({ width: 1, color: BORDER })
          .borderRadius(8)
          .onClick(() => this.onSelectSpecies(item.id))
        }, (item: BirdSpecies) => item.id)
          if (this.displayLimit < this.species.length) {
            Button('显示更多鸟种').onClick(() => { this.displayLimit += 30 })
          }
      }.padding({ left: 16, right: 16, top: 18, bottom: 28 })
    }.layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Off)
  }
}
