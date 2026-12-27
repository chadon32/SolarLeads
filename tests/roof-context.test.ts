import assert from "node:assert/strict";
import test from "node:test";
import { extractRoofContext } from "../src/lib/roof-context";
import { reconstructRoof } from "../src/lib/roof-reconstruction";
import { estimateGroundElevationMeters, fitSegmentPlanes } from "../src/lib/roof-scene-geometry";
import { buildSyntheticRoof, type SyntheticRoofOptions } from "./fixtures/synthetic-roofs";

function surroundings(options: SyntheticRoofOptions, editScan?: (roof: ReturnType<typeof buildSyntheticRoof>) => void) {
  const roof = buildSyntheticRoof("gable", options);
  editScan?.(roof);
  const grid = { width: roof.width, height: roof.height, bounds: roof.bounds };
  const ground = estimateGroundElevationMeters(roof.dsm);
  const segmentPlanes = fitSegmentPlanes({ panels: roof.panels, raster: roof.dsm, ...grid, origin: roof.origin, groundElevationMeters: ground, fallbackElevationMeters: 3.2 });
  const dsm = { raster: roof.dsm, ...grid };
  const mask = { raster: roof.mask, ...grid };
  const rebuilt = reconstructRoof({ dsm, mask, panels: roof.panels, segmentPlanes, origin: roof.origin, groundElevationMeters: ground });
  assert.ok(rebuilt);
  return { roof, context: extractRoofContext({ dsm, mask, buildingPixels: rebuilt.roofPixels, origin: roof.origin, groundElevationMeters: ground }) };
}

test("the house alone produces no surroundings", () => {
  const { context } = surroundings({});
  assert.deepEqual(context, { trees: [], buildings: [] });
});

test("a canopy outside the rooftop mask becomes a tree with its real size and height", () => {
  const { roof, context } = surroundings({ tree: true });
  assert.equal(context.trees.length, 1);
  const [tree] = context.trees;
  assert.ok(Math.hypot(tree.x - roof.tree!.x, tree.z - roof.tree!.z) < 0.5, `tree at (${tree.x}, ${tree.z})`);
  // The canopy rises above 2.5 m within ~2.7 m of its centre.
  assert.ok(Math.abs(tree.radiusM - 2.7) < 0.5, `radius ${tree.radiusM}`);
  assert.ok(Math.abs(tree.topM - 6) < 0.4, `top ${tree.topM}`);
  assert.ok(tree.canopyBaseM > 0.5 && tree.canopyBaseM < tree.topM - 1, `canopy base ${tree.canopyBaseM}`);
});

test("a neighbouring building comes back as a footprint and height", () => {
  const { context } = surroundings({ neighbor: true });
  assert.deepEqual(context.trees, []);
  assert.equal(context.buildings.length, 1);
  const [building] = context.buildings;
  assert.ok(Math.abs(building.heightM - 4) < 0.2, `height ${building.heightM}`);
  const xs = building.outline.map((point) => point.x), zs = building.outline.map((point) => point.z);
  // Footprint x 11–19, z −6–2, less the one-pixel mask erosion.
  assert.ok(Math.abs(Math.min(...xs) - 11.5) < 0.8 && Math.abs(Math.max(...xs) - 18.5) < 0.8, `x ${Math.min(...xs)}–${Math.max(...xs)}`);
  assert.ok(Math.abs(Math.min(...zs) - -5.5) < 0.8 && Math.abs(Math.max(...zs) - 1.5) < 0.8, `z ${Math.min(...zs)}–${Math.max(...zs)}`);
});

test("a neighbour's eave ring is part of that roof, not a row of trees", () => {
  // Real rooftop masks stop short of the eaves; the uncovered ring is tall
  // and outside every mask, but it hugs a roof.
  const { context } = surroundings({ neighbor: true, maskErosionPx: 2 });
  assert.equal(context.trees.length, 0, JSON.stringify(context.trees));
});

test("thin walls and fences are not drawn as trees", () => {
  const { context } = surroundings({ wall: true });
  assert.equal(context.trees.length, 0);
});

test("a flat roof missed by the rooftop mask does not become a tree", () => {
  const { context } = surroundings({ neighbor: true }, ({ mask, width }) => {
    for (let i = 0; i < mask.length; i++) {
      if (i % width >= width * 0.75) mask[i] = 0;
    }
  });
  assert.deepEqual(context.trees, []);
});

test("an unmasked hipped roof is not a tree even when its centre is higher on every side", () => {
  const { context } = surroundings({ neighbor: true, pixelSizeMeters: 0.5 }, ({ mask, dsm, width }) => {
    for (let row = 28; row < 44; row++) {
      for (let col = 62; col < 78; col++) {
        const i = row * width + col;
        mask[i] = 0;
        dsm[i] += 0.3 * Math.min(row - 28, 43 - row, col - 62, 77 - col);
      }
    }
  });
  assert.deepEqual(context.trees, []);
});

test("a broad raised surface is not subdivided into invented tree positions", () => {
  const { context } = surroundings({ pixelSizeMeters: 0.5 }, ({ dsm, width }) => {
    // A 6 x 16 metre sloping surface on the west side of the house.
    for (let row = 20; row < 52; row++) {
      for (let col = 4; col < 16; col++) dsm[row * width + col] += 3 + (row - 20) * 0.06;
    }
  });
  assert.deepEqual(context.trees, []);
});

test("a scan that cuts off the canopy does not guess its centre", () => {
  const { context } = surroundings({ tree: true, radiusMeters: 14 });
  assert.deepEqual(context.trees, []);
});

test("a distinct canopy survives alongside a neighbouring roof at viewer resolution", () => {
  const { context } = surroundings({ tree: true, neighbor: true, pixelSizeMeters: 0.25, mixedEdges: true, maskErosionPx: 2 });
  assert.equal(context.trees.length, 1);
  assert.equal(context.buildings.length, 1);
});
