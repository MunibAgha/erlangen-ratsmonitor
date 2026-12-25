import { describe, expect, it, mock, spyOn } from "bun:test";
import { render, waitFor } from "@testing-library/react";

import { ErlangenVectorCanvas } from "@/components/ErlangenVectorCanvas";

describe("ErlangenVectorCanvas", () => {
  it("draws areas, roads and labels", async () => {
    const fill = mock(() => undefined);
    const stroke = mock(() => undefined);
    const fillText = mock(() => undefined);
    const methods: Record<string, unknown> = {
      fill,
      stroke,
      fillText,
      measureText: () => ({ width: 60 }),
    };
    const context = new Proxy(methods, {
      get(target, property) {
        if (property in target) {
          return Reflect.get(target, property) as unknown;
        }
        return () => undefined;
      },
      set(target, property, value) {
        return Reflect.set(target, property, value);
      },
    });
    spyOn(window.HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );

    render(
      <ErlangenVectorCanvas
        center={{ latitude: 49.5932, longitude: 11.0075 }}
        zoom={14}
        width={800}
        height={560}
        markers={[{ latitude: 49.5975559, longitude: 10.9769011 }]}
      />,
    );

    await waitFor(() => {
      expect(fill).toHaveBeenCalled();
      expect(stroke).toHaveBeenCalled();
      expect(fillText).toHaveBeenCalled();
    });
  });
});
