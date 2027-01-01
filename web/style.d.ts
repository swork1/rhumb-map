// A style, its sources and layers, and the features in them.

type Position = number[];
export type Geometry =
  | { type: "Point"; coordinates: Position }
  | { type: "MultiPoint" | "LineString"; coordinates: Position[] }
  | { type: "MultiLineString" | "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] };
type AnyGeometry = Geometry | { type: "GeometryCollection"; geometries: AnyGeometry[] };
export interface Feature { type: "Feature"; id?: string | number; geometry: AnyGeometry | null; properties: { [name: string]: any } | null }
/** What a source with GeoJSON takes: the data, or its address. */
export type GeoJSONData = string | AnyGeometry | Feature | { type: "FeatureCollection"; features: Feature[] };

/** A feature that is drawn, or that is in a source. */
export interface GeoJSONFeature {
  type: "Feature";
  id?: string | number;
  geometry: Geometry;
  properties: { [name: string]: any };
  /** The layer that draws it. Features that come from asking a source have none. */
  layer?: LayerSpecification;
  source: string;
  sourceLayer?: string;
  /** What the page said about it with `setFeatureState`. */
  state: { [name: string]: any };
}

/** Says which feature a call is about. Vector tiles and map files need the `sourceLayer`. */
export interface FeatureIdentifier { source: string; sourceLayer?: string; id: string | number }

/** Such as `["get", "name"]`. */
export type ExpressionSpecification = [string, ...any[]];
export type FilterSpecification = ExpressionSpecification | boolean;

interface TiledSource { url?: string; tiles?: string[]; minzoom?: number; maxzoom?: number; bounds?: [number, number, number, number]; scheme?: "xyz" | "tms"; attribution?: string; volatile?: boolean }
type PromoteId = string | { [sourceLayer: string]: string };
type Corners = [[number, number], [number, number], [number, number], [number, number]];

export interface VectorSourceSpecification extends TiledSource { type: "vector"; promoteId?: PromoteId }
export interface RasterSourceSpecification extends TiledSource { type: "raster"; tileSize?: number }
export interface RasterDEMSourceSpecification extends TiledSource {
  type: "raster-dem"; tileSize?: number; encoding?: "terrarium" | "mapbox" | "custom";
  redFactor?: number; greenFactor?: number; blueFactor?: number; baseShift?: number;
}
export interface GeoJSONSourceSpecification {
  type: "geojson"; data: GeoJSONData; maxzoom?: number; attribution?: string; buffer?: number; tolerance?: number; filter?: FilterSpecification;
  cluster?: boolean; clusterRadius?: number; clusterMaxZoom?: number; clusterMinPoints?: number; clusterProperties?: { [name: string]: any };
  lineMetrics?: boolean; generateId?: boolean; promoteId?: PromoteId;
}
/** The corners go from the top left one around with the clock. */
export interface ImageSourceSpecification { type: "image"; url?: string; coordinates: Corners; attribution?: string }
export interface VideoSourceSpecification { type: "video"; urls: string[]; coordinates: Corners; attribution?: string }
export interface CanvasSourceSpecification { type: "canvas"; canvas: string | HTMLCanvasElement; coordinates: Corners; animate?: boolean; attribution?: string }
export type SourceSpecification = VectorSourceSpecification | RasterSourceSpecification | RasterDEMSourceSpecification | GeoJSONSourceSpecification
  | ImageSourceSpecification | VideoSourceSpecification | CanvasSourceSpecification;

interface LayerBase { id: string; minzoom?: number; maxzoom?: number; metadata?: unknown; paint?: { [name: string]: any }; layout?: { [name: string]: any } }
export interface BackgroundLayerSpecification extends LayerBase { type: "background" }
/** All layers but the background draw what is in a source. */
export interface SourceLayerSpecification extends LayerBase {
  type: "fill" | "line" | "circle" | "symbol" | "heatmap" | "fill-extrusion" | "raster" | "hillshade" | "color-relief";
  source: string; "source-layer"?: string; filter?: FilterSpecification;
}
export type LayerSpecification = BackgroundLayerSpecification | SourceLayerSpecification;

export interface TerrainSpecification { source: string; exaggeration?: number }
export interface SkySpecification { [name: string]: any }
export interface FogSpecification { [name: string]: any }
export interface LightSpecification { anchor?: "map" | "viewport"; color?: any; intensity?: any; position?: any }

export interface StyleSpecification {
  version: 8; name?: string; metadata?: unknown; center?: [number, number]; zoom?: number; bearing?: number; pitch?: number;
  sources: { [id: string]: SourceSpecification }; layers: LayerSpecification[];
  sprite?: string | { id: string; url: string }[]; glyphs?: string;
  terrain?: TerrainSpecification; sky?: SkySpecification; fog?: FogSpecification; light?: LightSpecification; transition?: { duration?: number; delay?: number };
  state?: { [name: string]: { default: any } };
  /** What a style has besides may be left out. The map names it in a warning. */
  [other: string]: unknown;
}

type Warp = "auto" | "perspective" | "flat";
type Told<T> = (error: Error | null, answer?: T) => void;
/** `clusterMaxZoom` is the last zoom with clusters, and `clusterRadius` is in pixels. */
export interface ClusterOptions { cluster?: boolean; clusterMaxZoom?: number; clusterRadius?: number }

interface TileCalls<Written> {
  serialize(): Written;
  /** Replaces the list of tile addresses. */
  setTiles(tiles: string[]): this;
  /** Replaces the address of the TileJSON. */
  setUrl(url: string): this;
}
/** What `getSource` gives. The `type` says which of these it is. */
export type VectorTileSource = { id: string } & VectorSourceSpecification & TileCalls<VectorSourceSpecification>;
export type RasterTileSource = { id: string } & RasterSourceSpecification & TileCalls<RasterSourceSpecification>;
export type RasterDEMTileSource = { id: string } & RasterDEMSourceSpecification & TileCalls<RasterDEMSourceSpecification>;
export interface GeoJSONFeatureDiff {
  id: string | number;
  newGeometry?: AnyGeometry | null;
  removeAllProperties?: boolean;
  removeProperties?: string[];
  addOrUpdateProperties?: { key: string; value: any }[];
}
export interface GeoJSONSourceDiff {
  removeAll?: boolean;
  remove?: (string | number)[];
  add?: Feature[];
  update?: GeoJSONFeatureDiff[];
}
export interface GeoJSONSource {
  readonly id: string;
  readonly type: "geojson";
  serialize(): GeoJSONSourceSpecification;
  /** The data that it has now. */
  getData(): Promise<GeoJSONData>;
  setData(data: GeoJSONData): this;
  /** Applies `{ removeAll, remove, add, update }` by feature id or `promoteId`. Refused with `generateId` or a source `filter`. */
  updateData(diff: GeoJSONSourceDiff): this;
  getClusterOptions(): Required<ClusterOptions>;
  setClusterOptions(options: ClusterOptions): this;
  /** The zoom at which a cluster falls apart. */
  getClusterExpansionZoom(cluster: number): Promise<number>;
  getClusterExpansionZoom(cluster: number, done: Told<number>): void;
  getClusterChildren(cluster: number): Promise<Feature[]>;
  getClusterChildren(cluster: number, done: Told<Feature[]>): void;
  /** The points in a cluster: at most 10, or as many as `most` says, after leaving out some. */
  getClusterLeaves(cluster: number, most?: number, skip?: number): Promise<Feature[]>;
  getClusterLeaves(cluster: number, most: number, skip: number, done: Told<Feature[]>): void;
}
interface PlacedSource<Written> {
  readonly id: string;
  readonly coordinates: Corners;
  serialize(): Written;
  setCoordinates(coordinates: Corners): this;
  /** How the picture is bent when its corners are not a rectangle. */
  getWarp(): Warp;
  setWarp(warp: Warp): this;
}
export interface ImageSource extends PlacedSource<ImageSourceSpecification> {
  readonly type: "image";
  updateImage(options: { url?: string; image?: ImageBitmap | HTMLImageElement | HTMLCanvasElement; coordinates?: Corners }): this;
}
export interface CanvasSource extends PlacedSource<CanvasSourceSpecification> { readonly type: "canvas"; getCanvas(): HTMLCanvasElement; play(): void; pause(): void }
export interface VideoSource extends PlacedSource<VideoSourceSpecification> {
  readonly type: "video"; getVideo(): HTMLVideoElement; play(): void; pause(): void; seek(seconds: number): void;
}
export type Source = VectorTileSource | RasterTileSource | RasterDEMTileSource | GeoJSONSource | ImageSource | CanvasSource | VideoSource;

export {};
