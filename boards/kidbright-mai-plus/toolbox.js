import { useWorkspaceStore } from "@/store/workspace"
import { localized, t } from "@/plugins/i18n"
import { BLOCKS } from "@/engine/extensions"
import { hasPoints } from "@/engine/landmarks/skeleton"

// a title must not break the toolbox XML
const xmlText = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")

// detect, then read the boxes: the same blocks for the project's detector and the everyday-object one
const blockAIDetectionUse = `
<block type="maix3_nn_yolo_detect"></block>
<block type="variables_set">
<field name="VAR">detect_results</field>
<value name="VALUE">
  <block type="maix3_nn_yolo_get_result_array"></block>
</value>
</block>
<block type="controls_forEach">
<field name="VAR">obj</field>
<value name="LIST">
  <block type="variables_get">
    <field name="VAR">detect_results</field>
  </block>
</value>
</block>
<block type="maix3_nn_yolo_get_count"></block>
<block type="maix3_nn_yolo_get">
<field name="data">center X</field>
<value name="obj">
  <block type="variables_get">
    <field name="VAR">obj</field>
  </block>
</value>
</block>`
// no training needed: YOLO11n on the 80 COCO classes (see maix3_nn_yolo_load_coco)
const blockAIEverydayObjects = withUse => `
<label text="${t('toolbox.label.everydayObjects')}"></label>
<block type="maix3_nn_yolo_load_coco"></block>
${withUse ? blockAIDetectionUse : ''}`

// The AI blocks of each kind of model, under the name of the project's type
// of model. Its extension says which kind it uses (`blocks` in its config).
const AI_BLOCKS = {
  [BLOCKS.DETECT]: label => `
<label text="${label}"></label>
<block type="maix3_nn_yolo_load"></block>
${blockAIDetectionUse}`,

  // the draw block for the types whose model finds points (hand, face, body)
  [BLOCKS.CLASSIFY]: (label, extension) => `
<label text="${label}"></label>
<block type="maix3_nn_classify_load"></block>
<block type="maix3_nn_classify_classify"></block>
${hasPoints(extension?.landmark) ? '<block type="maix3_nn_classify_draw"></block>' : ''}
<block type="maix3_nn_classify_get_result">
<field name="data">label</field>
</block>
`,
  [BLOCKS.VOICE]: label => `
<label text="${label}"></label>
<block type="maix3_nn_voice_load"></block>
<block type="maix3_nn_voice_get_rms"></block>
<block type="maix3_nn_voice_classify"></block>
<block type="maix3_nn_voice_get_result">
<field name="data">label</field>
</block>
`,
}

export default function () {

  const isHasAI = () => {
    const workspaceStore = useWorkspaceStore()
    console.log(workspaceStore.model)

    return workspaceStore.model
  }

  // The project's own model blocks when it has a model, else a line that
  // says how to make one. The everyday-object detector is object detection
  // without training, so it comes with the detection blocks (with the
  // detect and read blocks again unless the project's own are those) and in
  // a project that has no type of model yet; a hand pose project does not
  // get it.
  const categoryByModelType = () => {
    const { extension } = useWorkspaceStore()
    const blocks = isHasAI() ? AI_BLOCKS[extension?.blocks] : null
    const title = extension ? `<label text="${xmlText(localized(extension.title))}"></label>` : ""
    const own = blocks ? blocks(xmlText(localized(extension.title)), extension) : `${title}<label text="${xmlText(t("toolbox.label.noModelYet"))}"></label>`
    const everyday = !extension || extension.blocks === BLOCKS.DETECT

    return own + (everyday ? blockAIEverydayObjects(!(blocks && extension.blocks === BLOCKS.DETECT)) : "")
  }

  return [
    {
      name: t("toolbox.category.basic"),
      color: "#5BA58C",
      icon: `images/icons/basic_block_icon.svg`,
      blocks: [
        {
          xml: `<block type="display_camera"></block>
            <block type="display_fill_color"></block>
            <block type="display_draw_string">
              <field name="color">#ff0000</field>
              <value name="text">
                <shadow type="text">
                  <field name="TEXT">hello world</field>
                </shadow>
              </value>
              <value name="x">
                <shadow type="math_number">
                  <field name="NUM">10</field>
                </shadow>
              </value>
              <value name="y">
                <shadow type="math_number">
                  <field name="NUM">10</field>
                </shadow>
              </value>
              <value name="scale">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
            </block>
            <block type="text_print">
              <value name="TEXT">
                <shadow type="text">
                  <field name="TEXT">hello world</field>
                </shadow>
              </value>
            </block>
            <block type="maixpy3_delay">
              <value name="delay">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
            </block>
            <block type="main_forever"></block>
            `,
        },
      ],
    },
    true ?
      {
        name: t("toolbox.category.ai"),
        color: "#5ba58c",
        icon: `images/icons/ai.png`,
        blocks: [
          {
            xml: categoryByModelType(),
          },
        ],
      } : {},
    {
      name: t("toolbox.category.displayCamera"),
      color: "#9fa55b",
      icon: `images/icons/lcd.png`,
      blocks: [
        {
          xml: `<block type="display_get_width"></block>
          <block type="display_get_height"></block>
          <block type="display_resolution">
            <value name="width">
              <shadow type="math_number">
                <field name="NUM">640</field>
              </shadow>
            </value>
            <value name="height">
              <shadow type="math_number">
                <field name="NUM">480</field>
              </shadow>
            </value>
          </block>
          <block type="display_get_image"></block>
          <block type="display_show"></block>`,
        },
        {
          xml: `<label text="${t('toolbox.label.camera')}"></label>
            <block type="camera_width"></block>
            <block type="camera_height"></block>
            <block type="camera_resolution">
              <value name="width">
                <shadow type="math_number">
                  <field name="NUM">640</field>
                </shadow>
              </value>
              <value name="height">
                <shadow type="math_number">
                  <field name="NUM">480</field>
                </shadow>
              </value>
            </block>
            <block type="camera_capture"></block>
            <block type="camera_close"></block>`,
        },
        {
          xml: `           
          <block type="variables_set">
            <field name="VAR">img1</field>
            <value name="VALUE">
              <block type="image_new">
                <field name="color">#000000</field>
                <value name="width">
                  <shadow type="math_number">
                    <field name="NUM">640</field>
                  </shadow>
                </value>
                <value name="height">
                  <shadow type="math_number">
                    <field name="NUM">480</field>
                  </shadow>
                </value>
              </block>
            </value>
          </block>
          <block type="variables_set">
            <field name="VAR">img1</field>
            <value name="VALUE">
            <block type="camera_capture"></block>
            </value>
          </block>
        <label text="${t('toolbox.label.imageManipulation')}"></label>
        <block type="image_copy">
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
        </block>
        <block type="image_resize">
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="width">
            <shadow type="math_number">
              <field name="NUM">90</field>
            </shadow>
          </value>
          <value name="height">
            <shadow type="math_number">
              <field name="NUM">90</field>
            </shadow>
          </value>
        </block>
        <block type="image_rotate">
          <field name="angle">90</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
        </block>
        <block type="image_flip">
          <field name="direction">1</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
        </block>
        <block type="image_crop">
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="x">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="y">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="w">
            <shadow type="math_number">
              <field name="NUM">50</field>
            </shadow>
          </value>
          <value name="h">
            <shadow type="math_number">
              <field name="NUM">50</field>
            </shadow>
          </value>
        </block>
        <label text="${t('toolbox.label.imageDrawing')}"></label>
        <block type="image_draw_string">
          <field name="color">#ff0000</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="text">
            <shadow type="text">
              <field name="TEXT">hello world</field>
            </shadow>
          </value>
          <value name="x">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="y">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="scale">
            <shadow type="math_number">
              <field name="NUM">1</field>
            </shadow>
          </value>
          <value name="thickness">
            <shadow type="math_number">
              <field name="NUM">1</field>
            </shadow>
          </value>
        </block>
        <block type="image_draw_line">
          <field name="color">#ff0000</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="x1">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="y1">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="x2">
            <shadow type="math_number">
              <field name="NUM">60</field>
            </shadow>
          </value>
          <value name="y2">
            <shadow type="math_number">
              <field name="NUM">60</field>
            </shadow>
          </value>
          <value name="thickness">
            <shadow type="math_number">
              <field name="NUM">3</field>
            </shadow>
          </value>
        </block>
        <block type="image_draw_rectangle">
          <field name="color">#ff0000</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="x">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="y">
            <shadow type="math_number">
              <field name="NUM">10</field>
            </shadow>
          </value>
          <value name="w">
            <shadow type="math_number">
              <field name="NUM">50</field>
            </shadow>
          </value>
          <value name="h">
            <shadow type="math_number">
              <field name="NUM">50</field>
            </shadow>
          </value>
          <value name="thickness">
            <shadow type="math_number">
              <field name="NUM">3</field>
            </shadow>
          </value>
        </block>
        <block type="image_draw_circle">
          <field name="color">#ff0000</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="x1">
            <shadow type="math_number">
              <field name="NUM">50</field>
            </shadow>
          </value>
          <value name="y1">
            <shadow type="math_number">
              <field name="NUM">50</field>
            </shadow>
          </value>
          <value name="radius">
            <shadow type="math_number">
              <field name="NUM">20</field>
            </shadow>
          </value>
          <value name="thickness">
            <shadow type="math_number">
              <field name="NUM">3</field>
            </shadow>
          </value>
        </block>
        <block type="image_draw_ellipse">
          <field name="color">#ff0000</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="x1">
            <shadow type="math_number">
              <field name="NUM">100</field>
            </shadow>
          </value>
          <value name="y1">
            <shadow type="math_number">
              <field name="NUM">100</field>
            </shadow>
          </value>
          <value name="radius_x">
            <shadow type="math_number">
              <field name="NUM">40</field>
            </shadow>
          </value>
          <value name="radius_y">
            <shadow type="math_number">
              <field name="NUM">60</field>
            </shadow>
          </value>
          <value name="rotate">
            <shadow type="math_number">
              <field name="NUM">0</field>
            </shadow>
          </value>
          <value name="angle_start">
            <shadow type="math_number">
              <field name="NUM">0</field>
            </shadow>
          </value>
          <value name="angle_end">
            <shadow type="math_number">
              <field name="NUM">360</field>
            </shadow>
          </value>
          <value name="thickness">
            <shadow type="math_number">
              <field name="NUM">3</field>
            </shadow>
          </value>
        </block>
        <block type="image_draw_cross">
          <field name="color">#ff0000</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="x">
            <shadow type="math_number"><field name="NUM">10</field></shadow>
          </value>
          <value name="y">
            <shadow type="math_number"><field name="NUM">10</field></shadow>
          </value>
          <value name="size">
            <shadow type="math_number"><field name="NUM">5</field></shadow>
          </value>
          <value name="thickness">
            <shadow type="math_number"><field name="NUM">1</field></shadow>
          </value>
        </block>
        <block type="image_draw_arrow">
          <field name="color">#ff0000</field>
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="x1">
            <shadow type="math_number"><field name="NUM">10</field></shadow>
          </value>
          <value name="y1">
            <shadow type="math_number"><field name="NUM">10</field></shadow>
          </value>
          <value name="x2">
            <shadow type="math_number"><field name="NUM">50</field></shadow>
          </value>
          <value name="y2">
            <shadow type="math_number"><field name="NUM">50</field></shadow>
          </value>
          <value name="thickness">
            <shadow type="math_number"><field name="NUM">1</field></shadow>
          </value>
        </block>
        <block type="image_draw_image">
          <value name="image">
            <block type="variables_get">
              <field name="VAR">img1</field>
            </block>
          </value>
          <value name="image2">
            <block type="variables_get">
              <field name="VAR">img2</field>
            </block>
          </value>
          <value name="x">
            <shadow type="math_number"><field name="NUM">0</field></shadow>
          </value>
          <value name="y">
            <shadow type="math_number"><field name="NUM">0</field></shadow>
          </value>
        </block>
        `,
        },
        {
          xml: `<label text="${t('toolbox.label.loadSaveFormatImage')}"></label> 
          <block type="image_open">
            <field name="path">./tmp.png</field>
            <value name="var">
              <block type="variables_get">
                <field name="VAR">img1</field>
              </block>
            </value>
          </block>
          <block type="image_save">
            <field name="path">./tmp.png</field>
            <value name="image">
              <block type="variables_get">
                <field name="VAR">img1</field>
              </block>
            </value>
          </block>
          <block type="image_to_format">
            <value name="image">
              <block type="variables_get">
                <field name="VAR">img1</field>
              </block>
            </value>
          </block>
          <block type="image_to_bytes">
            <value name="image">
              <block type="variables_get">
                <field name="VAR">img1</field>
              </block>
            </value>
          </block>
          <block type="image_from_bytes">
            <value name="width">
              <shadow type="math_number"><field name="NUM">640</field></shadow>
            </value>
            <value name="height">
              <shadow type="math_number"><field name="NUM">480</field></shadow>
            </value>
          </block>
          `,
        },
      ],
    },
    {
      name: t("toolbox.category.loops"),
      color: "#56A668",
      icon: `images/icons/loop.png`,
      blocks: [
        {
          xml: `
              <block type="controls_repeat_ext">
              <value name="TIMES">
                <shadow type="math_number">
                  <field name="NUM">10</field>
                </shadow>
              </value>
            </block>
            <block type="controls_whileUntil">
              <field name="MODE">WHILE</field>
              <value name="BOOL">
                <shadow type="logic_boolean">
                  <field name="BOOL">TRUE</field>
                </shadow>
              </value>
            </block>
            <block type="controls_for">
              <field name="VAR" id="oCd]8vxz-Mau~M!KFR_v">i</field>
              <value name="FROM">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
              <value name="TO">
                <shadow type="math_number">
                  <field name="NUM">10</field>
                </shadow>
              </value>
              <value name="BY">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
            </block>
            <block type="controls_forEach">
              <field name="VAR" id="$mr50Jzs+==5*:$9X;}r">j</field>
            </block>
            <block type="controls_flow_statements" disabled="false">
              <field name="FLOW">BREAK</field>
            </block>`,
        },

        // "controls_flow_statements",
      ],
    },
    {
      name: t("toolbox.category.logic"),
      color: "#617E95",
      icon: `images/icons/logn.png`,
      blocks: [
        {
          xml: `
              <block type="controls_if">
              </block>
              <block type="controls_if">
                <mutation else="1"></mutation>
              </block>
              <block type="controls_if">
                <mutation elseif="1" else="1"></mutation>
              </block>
              <block type="logic_compare">
                <field name="OP">EQ</field>
              </block>
              <block type="logic_operation">
                <field name="OP">AND</field>
              </block>

              <block type="logic_boolean">
                <field name="BOOL">TRUE</field>
              </block>

              <block type="logic_negate"></block>
              <block type="logic_null"></block>    
            `,
        },
      ],
    },
    {
      name: t("toolbox.category.math"),
      color: "#3A4F8B",
      icon: `images/icons/math.png`,
      blocks: [

        {
          xml: `
              <block type="math_number">
              <field name="NUM">0</field>
            </block>
            <block type="math_arithmetic">
              <field name="OP">ADD</field>
              <value name="A">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
              <value name="B">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
            </block>
            <block type="math_single">
              <field name="OP">ROOT</field>
              <value name="NUM">
                <shadow type="math_number">
                  <field name="NUM">9</field>
                </shadow>
              </value>
            </block>
            <block type="math_trig">
              <field name="OP">SIN</field>
              <value name="NUM">
                <shadow type="math_number">
                  <field name="NUM">45</field>
                </shadow>
              </value>
            </block>
            <block type="math_constant">
              <field name="CONSTANT">PI</field>
            </block>
            <block type="math_random_int">
              <value name="FROM">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
              <value name="TO">
                <shadow type="math_number">
                  <field name="NUM">100</field>
                </shadow>
              </value>
            </block>
            <block type="math_number_property">
              <mutation divisor_input="false"></mutation>
              <field name="PROPERTY">EVEN</field>
              <value name="NUMBER_TO_CHECK">
                <shadow type="math_number">
                  <field name="NUM">0</field>
                </shadow>
              </value>
            </block>
            <block type="math_round">
              <field name="OP">ROUND</field>
              <value name="NUM">
                <shadow type="math_number">
                  <field name="NUM">3.1</field>
                </shadow>
              </value>
            </block>
            <block type="math_on_list">
              <mutation op="SUM"></mutation>
              <field name="OP">SUM</field>
            </block>
            <block type="math_modulo">
              <value name="DIVIDEND">
                <shadow type="math_number">
                  <field name="NUM">64</field>
                </shadow>
              </value>
              <value name="DIVISOR">
                <shadow type="math_number">
                  <field name="NUM">10</field>
                </shadow>
              </value>
            </block>
              `,
        },
      ],
    },
    {
      name: t("toolbox.category.gpio"),
      color: "#a5745b",
      icon: `images/icons/gpio.png`,
      blocks: [
        {
          // <block type="maixpy3_gpio_when_switch">
          //   <field name="switch">S1</field>
          // </block>            
          xml: `<label text="${t('toolbox.label.gpioSensors')}"></label>
            <block type="maixpy3_gpio_switch">
              <field name="switch">S1</field>
            </block>
            <block type="maixpy3_gpio_buzzer">
              <value name="delay">
                <shadow type="math_number">
                  <field name="NUM">1</field>
                </shadow>
              </value>
            </block>
            <block type="maixpy3_gpio_get">
              <field name="pin">PH14</field>
            </block>
            <block type="maixpy3_gpio_set">
              <field name="pin">PH14</field>
              <value name="value">
                <shadow type="logic_boolean">
                  <field name="BOOL">TRUE</field>
                </shadow>
              </value>
            </block>    
            <block type="board_get_acc">       
            </block>
            <block type="board_get_gyro">       
            </block>
            <block type="maixpy3_gpio_servo">
              <field name="pin">IO7</field>
              <value name="angle">
                <shadow type="math_number">
                  <field name="NUM">90</field>
                </shadow>
              </value>
            </block>
            <block type="board_led">
              <value name="brightness">
                <shadow type="math_number">
                  <field name="NUM">255</field>
                </shadow>
              </value>
            </block>
            <block type="maixpy3_gpio_rgb_hex">
              <field name="color">#ff0000</field>
              <field name="pin_r">A23</field>
              <field name="pin_g">A27</field>
              <field name="pin_b">A25</field>
            </block>
            <block type="maixpy3_gpio_rgb">
              <field name="pin_r">A23</field>
              <field name="pin_g">A27</field>
              <field name="pin_b">A25</field>
              <value name="r">
                <shadow type="math_number">
                  <field name="NUM">255</field>
                </shadow>
              </value>
              <value name="g">
                <shadow type="math_number">
                  <field name="NUM">50</field>
                </shadow>
              </value>
              <value name="b">
                <shadow type="math_number">
                  <field name="NUM">50</field>
                </shadow>
              </value>
            </block>
                      `,
          //  <block type="board_get_acc_tap">
          //  </block> 

          //  <block type="maixpy3_gpio_servo">
          //    <field name="pin">PH14</field>
          //    <value name="angle">
          //      <shadow type="math_number">
          //        <field name="NUM">90</field>
          //      </shadow>
          //    </value>
          //  </block>
        },
      ],
    },
    {
      name: t("toolbox.category.text"),
      color: "#5ba593",
      icon: `images/icons/font.png`,
      blocks: [
        {
          xml: `<block type="text_print">
            <value name="TEXT">
              <shadow type="text">
                <field name="TEXT">abc</field>
              </shadow>
            </value>
          </block>
          <block type="text">
            <field name="TEXT"></field>
          </block>
          <block type="text_join">
            <mutation items="2"></mutation>
          </block>
          <block type="text_append">
            <field name="VAR" id="4_)Y[X}8X0gDCBZ^E^@=">item</field>
            <value name="TEXT">
              <shadow type="text">
                <field name="TEXT"></field>
              </shadow>
            </value>
          </block>
          <block type="text_length">
            <value name="VALUE">
              <shadow type="text">
                <field name="TEXT">abc</field>
              </shadow>
            </value>
          </block>
          <block type="text_isEmpty">
            <value name="VALUE">
              <shadow type="text">
                <field name="TEXT"></field>
              </shadow>
            </value>
          </block>
          <block type="text_indexOf">
            <field name="END">FIRST</field>
            <value name="VALUE">
              <block type="variables_get">
                <field name="VAR" id="w?c^VN3B@+F{n;gnKLfk">text</field>
              </block>
            </value>
            <value name="FIND">
              <shadow type="text">
                <field name="TEXT">abc</field>
              </shadow>
            </value>
          </block>
          <block type="text_charAt">
            <mutation at="true"></mutation>
            <field name="WHERE">FROM_START</field>
            <value name="VALUE">
              <block type="variables_get">
                <field name="VAR" id="w?c^VN3B@+F{n;gnKLfk">text</field>
              </block>
            </value>
          </block>
          <block type="text_getSubstring">
            <mutation at1="true" at2="true"></mutation>
            <field name="WHERE1">FROM_START</field>
            <field name="WHERE2">FROM_START</field>
            <value name="STRING">
              <block type="variables_get">
                <field name="VAR" id="w?c^VN3B@+F{n;gnKLfk">text</field>
              </block>
            </value>
          </block>
          <block type="text_changeCase">
            <field name="CASE">UPPERCASE</field>
            <value name="TEXT">
              <shadow type="text">
                <field name="TEXT">abc</field>
              </shadow>
            </value>
          </block>
          <block type="text_trim">
            <field name="MODE">BOTH</field>
            <value name="TEXT">
              <shadow type="text">
                <field name="TEXT">abc</field>
              </shadow>
            </value>
          </block>`,
        },
      ],
    },
    {
      name: t("toolbox.category.list"),
      color: "#745ba5",
      icon: `images/icons/list.png`,
      blocks: [
        {
          xml: `<block type="lists_create_with">
                <mutation items="0"></mutation>
              </block>
              <block type="lists_create_with">
                <mutation items="3"></mutation>
                <value name="ADD0">
                  <shadow type="math_number">
                    <field name="NUM">1</field>
                  </shadow>
                </value>
                <value name="ADD1">
                  <shadow type="math_number">
                    <field name="NUM">2</field>
                  </shadow>
                </value>
                <value name="ADD2">
                  <shadow type="math_number">
                    <field name="NUM">3</field>
                  </shadow>
                </value>
              </block>
              <block type="lists_repeat">
                <value name="NUM">
                  <shadow type="math_number">
                    <field name="NUM">5</field>
                  </shadow>
                </value>
              </block>
              <block type="lists_length"></block>
              <block type="lists_isEmpty"></block>
              <block type="lists_indexOf">
                <field name="END">FIRST</field>
                <value name="FIND">
                  <shadow type="text">
                    <field name="TEXT">test</field>
                  </shadow>
                </value>
              </block>
              <block type="lists_getIndex">
                <mutation statement="false" at="true"></mutation>
                <field name="MODE">GET</field>
                <field name="WHERE">FROM_START</field>
                <value name="AT">
                  <shadow type="math_number">
                    <field name="NUM">5</field>
                  </shadow>
                </value>
              </block>
              <block type="lists_setIndex">
                <mutation at="true"></mutation>
                <field name="MODE">SET</field>
                <field name="WHERE">FROM_START</field>
                <value name="AT">
                  <shadow type="math_number">
                    <field name="NUM">5</field>
                  </shadow>
                </value>
                <value name="TO">
                  <shadow type="text">
                    <field name="TEXT">test</field>
                  </shadow>
                </value>
              </block>
              <block type="lists_getSublist">
                <mutation at1="true" at2="true"></mutation>
                <field name="WHERE1">FROM_START</field>
                <field name="WHERE2">FROM_START</field>
                <value name="AT1">
                  <shadow type="math_number">
                    <field name="NUM">1</field>
                  </shadow>
                </value>
                <value name="AT2">
                  <shadow type="math_number">
                    <field name="NUM">10</field>
                  </shadow>
                </value>
              </block>
              <block type="lists_split">
                <mutation mode="SPLIT"></mutation>
                <field name="MODE">SPLIT</field>
                <value name="INPUT">
                  <shadow type="text">
                    <field name="TEXT">1,2,3,4,5</field>
                  </shadow>
                </value>
                <value name="DELIM">
                  <shadow type="text">
                    <field name="TEXT">,</field>
                  </shadow>
                </value>
              </block>
              <block type="lists_sort">
                <field name="TYPE">NUMERIC</field>
                <field name="DIRECTION">1</field>
              </block>`,
        },
      ],
    },
    {
      name: t("toolbox.category.variables"),
      color: "#a55b80",
      icon: `images/icons/var.png`,
      blocks: "VARIABLE",
    },
    {
      name: t("toolbox.category.functions"),
      color: "#995ba5",
      icon: `images/icons/function.png`,
      blocks: "PROCEDURE",
    },
  ];
}
