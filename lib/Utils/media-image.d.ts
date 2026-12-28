export declare const getImageProcessingLibrary: () => Promise<{
    sharp: {
        default: typeof import("sharp");
        cache(options?: boolean | import("sharp").CacheOptions): import("sharp").CacheResult;
        concurrency(concurrency?: number): number;
        counters(): import("sharp").SharpCounters;
        simd(enable?: boolean): boolean;
        block(options: {
            operation: string[];
        }): void;
        unblock(options: {
            operation: string[];
        }): void;
        format: import("sharp").FormatEnum;
        versions: {
            aom?: string | undefined;
            archive?: string | undefined;
            cairo?: string | undefined;
            cgif?: string | undefined;
            exif?: string | undefined;
            expat?: string | undefined;
            ffi?: string | undefined;
            fontconfig?: string | undefined;
            freetype?: string | undefined;
            fribidi?: string | undefined;
            glib?: string | undefined;
            harfbuzz?: string | undefined;
            heif?: string | undefined;
            highway?: string | undefined;
            imagequant?: string | undefined;
            lcms?: string | undefined;
            mozjpeg?: string | undefined;
            pango?: string | undefined;
            pixman?: string | undefined;
            png?: string | undefined;
            "proxy-libintl"?: string | undefined;
            rsvg?: string | undefined;
            sharp: string;
            spng?: string | undefined;
            tiff?: string | undefined;
            vips: string;
            webp?: string | undefined;
            xml?: string | undefined;
            "zlib-ng"?: string | undefined;
        };
        interpolators: import("sharp").Interpolators;
        queue: NodeJS.EventEmitter;
        gravity: import("sharp").GravityEnum;
        strategy: import("sharp").StrategyEnum;
        kernel: import("sharp").KernelEnum;
        fit: import("sharp").FitEnum;
        bool: import("sharp").BoolEnum;
    };
    jimp?: undefined;
} | {
    jimp: {
        default: import("@jimp/core").JimpConstructors & {
            MIME_JPEG: "image/jpeg";
        } & {
            MIME_PNG: "image/png";
            PNG_FILTER_AUTO: -1;
            PNG_FILTER_NONE: 0;
            PNG_FILTER_SUB: 1;
            PNG_FILTER_UP: 2;
            PNG_FILTER_AVERAGE: 3;
            PNG_FILTER_PATH: 4;
        } & {
            MIME_BMP: "image/bmp";
            MIME_X_MS_BMP: "image/x-ms-bmp";
        } & {
            MIME_TIFF: "image/tiff";
        } & {
            MIME_GIF: "image/gif";
        } & {
            measureText(font: import("@jimp/plugin-print").Font, text: import("@jimp/plugin-print").PrintableText): number;
            measureTextHeight(font: import("@jimp/plugin-print").Font, text: import("@jimp/plugin-print").PrintableText, maxWidth: number): number;
            FONT_SANS_8_BLACK: string;
            FONT_SANS_10_BLACK: string;
            FONT_SANS_12_BLACK: string;
            FONT_SANS_14_BLACK: string;
            FONT_SANS_16_BLACK: string;
            FONT_SANS_32_BLACK: string;
            FONT_SANS_64_BLACK: string;
            FONT_SANS_128_BLACK: string;
            FONT_SANS_8_WHITE: string;
            FONT_SANS_16_WHITE: string;
            FONT_SANS_32_WHITE: string;
            FONT_SANS_64_WHITE: string;
            FONT_SANS_128_WHITE: string;
            loadFont(file: string): Promise<import("@jimp/plugin-print").Font>;
            loadFont(file: string, cb: import("@jimp/core").GenericCallback<import("@jimp/plugin-print").Font, any, any>): Promise<never>;
        } & {
            RESIZE_NEAREST_NEIGHBOR: "nearestNeighbor";
            RESIZE_BILINEAR: "bilinearInterpolation";
            RESIZE_BICUBIC: "bicubicInterpolation";
            RESIZE_HERMITE: "hermiteInterpolation";
            RESIZE_BEZIER: "bezierInterpolation";
        } & {
            prototype: import("jimp");
            encoders: {
                "image/jpeg": import("@jimp/core").EncoderFn;
            } & {
                "image/png": import("@jimp/core").EncoderFn;
            } & {
                "image/bmp": import("@jimp/core").EncoderFn;
                "image/x-ms-bmp": import("@jimp/core").EncoderFn;
            } & {
                "image/tiff": import("@jimp/core").EncoderFn;
            };
            decoders: {
                "image/jpeg": import("@jimp/core").DecoderFn;
            } & {
                "image/png": import("@jimp/core").DecoderFn;
            } & {
                "image/bmp": import("@jimp/core").DecoderFn;
                "image/x-ms-bmp": import("@jimp/core").DecoderFn;
            } & {
                "image/tiff": import("@jimp/core").DecoderFn;
            } & {
                "image/gif": import("@jimp/core").DecoderFn;
            };
        };
        prototype: import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass;
        AUTO: -1;
        BLEND_SOURCE_OVER: string;
        BLEND_DESTINATION_OVER: string;
        BLEND_MULTIPLY: string;
        BLEND_ADD: string;
        BLEND_SCREEN: string;
        BLEND_OVERLAY: string;
        BLEND_DARKEN: string;
        BLEND_LIGHTEN: string;
        BLEND_HARDLIGHT: string;
        BLEND_DIFFERENCE: string;
        BLEND_EXCLUSION: string;
        HORIZONTAL_ALIGN_LEFT: 1;
        HORIZONTAL_ALIGN_CENTER: 2;
        HORIZONTAL_ALIGN_RIGHT: 4;
        VERTICAL_ALIGN_TOP: 8;
        VERTICAL_ALIGN_MIDDLE: 16;
        VERTICAL_ALIGN_BOTTOM: 32;
        EDGE_EXTEND: 1;
        EDGE_WRAP: 2;
        EDGE_CROP: 3;
        appendConstructorOption<Args extends any[], J extends import("@jimp/core").Jimp = import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>(name: string, test: (...args: any[]) => boolean, run: (this: J, resolve: (jimp?: J | undefined) => any, reject: (reason: Error) => any, ...args: any[]) => any): void;
        read(path: string, cb?: import("@jimp/core").ImageCallback<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass> | undefined): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        read(image: import("@jimp/core").Jimp, cb?: import("@jimp/core").ImageCallback<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass> | undefined): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        read(data: Buffer, cb?: import("@jimp/core").ImageCallback<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass> | undefined): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        read(w: number, h: number, background?: number | string, cb?: import("@jimp/core").ImageCallback<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass> | undefined): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        create(path: string): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        create(image: import("@jimp/core").Jimp): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        create(data: Buffer): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        create(w: number, h: number, background?: number | string): Promise<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        rgbaToInt(r: number, g: number, b: number, a: number, cb?: import("@jimp/core").GenericCallback<number, any, import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass> | undefined): number;
        intToRGBA(i: number, cb?: import("@jimp/core").GenericCallback<import("@jimp/core").RGBA>): import("@jimp/core").RGBA;
        cssColorToHex(cssColor: string): number;
        limit255(n: number): number;
        diff(img1: import("@jimp/core").Jimp, img2: import("@jimp/core").Jimp, threshold?: number): import("@jimp/core/types/jimp").DiffReturn<import("@jimp/core").Jimp & import("@jimp/jpeg").JpegClass & import("@jimp/png").PNGClass & import("@jimp/plugin-blit").Blit & import("@jimp/plugin-blur").Blur & import("@jimp/plugin-circle").Circle & import("@jimp/plugin-color").Color & import("@jimp/plugin-contain").Contain & import("@jimp/plugin-cover").Cover & import("@jimp/plugin-displace").Displace & import("@jimp/plugin-dither").Dither & import("@jimp/plugin-flip").Flip & import("@jimp/plugin-fisheye").Fisheye & import("@jimp/plugin-gaussian").Gaussian & import("@jimp/plugin-invert").Invert & import("@jimp/plugin-mask").Mask & import("@jimp/plugin-normalize").Normalize & import("@jimp/plugin-rotate").Rotate & import("@jimp/plugin-scale").Scale & import("@jimp/plugin-shadow").Shadow & import("@jimp/plugin-threshold").Threshold & import("@jimp/plugin-crop").CropClass & import("@jimp/plugin-print").PrintClass & import("@jimp/plugin-resize").ResizeClass>;
        distance(img1: import("@jimp/core").Jimp, img2: import("@jimp/core").Jimp): number;
        compareHashes(hash1: string, hash2: string): number;
        colorDiff(rgba1: import("@jimp/core").RGB, rgba2: import("@jimp/core").RGB): number;
        colorDiff(rgba1: import("@jimp/core").RGBA, rgba2: import("@jimp/core").RGBA): number;
        MIME_JPEG: "image/jpeg";
        MIME_PNG: "image/png";
        PNG_FILTER_AUTO: -1;
        PNG_FILTER_NONE: 0;
        PNG_FILTER_SUB: 1;
        PNG_FILTER_UP: 2;
        PNG_FILTER_AVERAGE: 3;
        PNG_FILTER_PATH: 4;
        MIME_BMP: "image/bmp";
        MIME_X_MS_BMP: "image/x-ms-bmp";
        MIME_TIFF: "image/tiff";
        MIME_GIF: "image/gif";
        measureText(font: import("@jimp/plugin-print").Font, text: import("@jimp/plugin-print").PrintableText): number;
        measureTextHeight(font: import("@jimp/plugin-print").Font, text: import("@jimp/plugin-print").PrintableText, maxWidth: number): number;
        FONT_SANS_8_BLACK: string;
        FONT_SANS_10_BLACK: string;
        FONT_SANS_12_BLACK: string;
        FONT_SANS_14_BLACK: string;
        FONT_SANS_16_BLACK: string;
        FONT_SANS_32_BLACK: string;
        FONT_SANS_64_BLACK: string;
        FONT_SANS_128_BLACK: string;
        FONT_SANS_8_WHITE: string;
        FONT_SANS_16_WHITE: string;
        FONT_SANS_32_WHITE: string;
        FONT_SANS_64_WHITE: string;
        FONT_SANS_128_WHITE: string;
        loadFont(file: string): Promise<import("@jimp/plugin-print").Font>;
        loadFont(file: string, cb: import("@jimp/core").GenericCallback<import("@jimp/plugin-print").Font, any, any>): Promise<never>;
        RESIZE_NEAREST_NEIGHBOR: "nearestNeighbor";
        RESIZE_BILINEAR: "bilinearInterpolation";
        RESIZE_BICUBIC: "bicubicInterpolation";
        RESIZE_HERMITE: "hermiteInterpolation";
        RESIZE_BEZIER: "bezierInterpolation";
        encoders: {
            "image/jpeg": import("@jimp/core").EncoderFn;
        } & {
            "image/png": import("@jimp/core").EncoderFn;
        } & {
            "image/bmp": import("@jimp/core").EncoderFn;
            "image/x-ms-bmp": import("@jimp/core").EncoderFn;
        } & {
            "image/tiff": import("@jimp/core").EncoderFn;
        };
        decoders: {
            "image/jpeg": import("@jimp/core").DecoderFn;
        } & {
            "image/png": import("@jimp/core").DecoderFn;
        } & {
            "image/bmp": import("@jimp/core").DecoderFn;
            "image/x-ms-bmp": import("@jimp/core").DecoderFn;
        } & {
            "image/tiff": import("@jimp/core").DecoderFn;
        } & {
            "image/gif": import("@jimp/core").DecoderFn;
        };
    };
    sharp?: undefined;
}>;
//# sourceMappingURL=media-image.d.ts.map