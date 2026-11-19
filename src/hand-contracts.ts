import type { ActorId } from './ensemble-acting';
import type { FingerContract } from './finger-acting';
export const HAND_CONTRACTS: Partial<Record<ActorId,FingerContract>> = {
  "sam": {
    "schemaVersion": 1,
    "actorId": "sam",
    "clockId": "conclave.scene.visible.seconds",
    "originalJointNames": [
      "Root",
      "Pelvis",
      "Spine",
      "Chest",
      "Clavicle_L",
      "Upper_L",
      "Fore_L",
      "ForeTwist_L",
      "Hand_L",
      "Clavicle_R",
      "Upper_R",
      "Fore_R",
      "ForeTwist_R",
      "Hand_R",
      "Head",
      "Thigh_L",
      "Shin_L",
      "Foot_L",
      "Thigh_R",
      "Shin_R",
      "Foot_R"
    ],
    "status": "qa-approved",
    "joints": [
      {
        "nodeName": "Sam_Finger_L_Index_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Index",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Index_PIP",
        "parentName": "Sam_Finger_L_Index_MCP",
        "side": "L",
        "digit": "Index",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Sam_Finger_L_Index_DIP",
        "parentName": "Sam_Finger_L_Index_PIP",
        "side": "L",
        "digit": "Index",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Middle_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Middle",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Middle_PIP",
        "parentName": "Sam_Finger_L_Middle_MCP",
        "side": "L",
        "digit": "Middle",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Sam_Finger_L_Middle_DIP",
        "parentName": "Sam_Finger_L_Middle_PIP",
        "side": "L",
        "digit": "Middle",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Ring_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Ring",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Ring_PIP",
        "parentName": "Sam_Finger_L_Ring_MCP",
        "side": "L",
        "digit": "Ring",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Sam_Finger_L_Ring_DIP",
        "parentName": "Sam_Finger_L_Ring_PIP",
        "side": "L",
        "digit": "Ring",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Little_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Little",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Little_PIP",
        "parentName": "Sam_Finger_L_Little_MCP",
        "side": "L",
        "digit": "Little",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Sam_Finger_L_Little_DIP",
        "parentName": "Sam_Finger_L_Little_PIP",
        "side": "L",
        "digit": "Little",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_L_Thumb_CMC",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Thumb",
        "segment": "CMC",
        "appended": true,
        "flexAxis": [
          -0.6757246285173463,
          -0.7371541402007414,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      },
      {
        "nodeName": "Sam_Finger_L_Thumb_MCP",
        "parentName": "Sam_Finger_L_Thumb_CMC",
        "side": "L",
        "digit": "Thumb",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.6757246285173463,
          -0.7371541402007414,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      },
      {
        "nodeName": "Sam_Finger_L_Thumb_IP",
        "parentName": "Sam_Finger_L_Thumb_MCP",
        "side": "L",
        "digit": "Thumb",
        "segment": "IP",
        "appended": true,
        "flexAxis": [
          -0.6757246285173463,
          -0.7371541402007414,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      },
      {
        "nodeName": "Sam_Finger_R_Index_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Index",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      },
      {
        "nodeName": "Sam_Finger_R_Index_PIP",
        "parentName": "Sam_Finger_R_Index_MCP",
        "side": "R",
        "digit": "Index",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_R_Index_DIP",
        "parentName": "Sam_Finger_R_Index_PIP",
        "side": "R",
        "digit": "Index",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      },
      {
        "nodeName": "Sam_Finger_R_Middle_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Middle",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_R_Middle_PIP",
        "parentName": "Sam_Finger_R_Middle_MCP",
        "side": "R",
        "digit": "Middle",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Sam_Finger_R_Middle_DIP",
        "parentName": "Sam_Finger_R_Middle_PIP",
        "side": "R",
        "digit": "Middle",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_R_Ring_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Ring",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_R_Ring_PIP",
        "parentName": "Sam_Finger_R_Ring_MCP",
        "side": "R",
        "digit": "Ring",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Sam_Finger_R_Ring_DIP",
        "parentName": "Sam_Finger_R_Ring_PIP",
        "side": "R",
        "digit": "Ring",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_R_Little_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Little",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_R_Little_PIP",
        "parentName": "Sam_Finger_R_Little_MCP",
        "side": "R",
        "digit": "Little",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Sam_Finger_R_Little_DIP",
        "parentName": "Sam_Finger_R_Little_PIP",
        "side": "R",
        "digit": "Little",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -1,
          0,
          0
        ],
        "safeMaxFlexRadians": 0.026179938779914945
      },
      {
        "nodeName": "Sam_Finger_R_Thumb_CMC",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Thumb",
        "segment": "CMC",
        "appended": true,
        "flexAxis": [
          -0.6957952158270121,
          0.7182402227891738,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      },
      {
        "nodeName": "Sam_Finger_R_Thumb_MCP",
        "parentName": "Sam_Finger_R_Thumb_CMC",
        "side": "R",
        "digit": "Thumb",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.6957952158270121,
          0.7182402227891738,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      },
      {
        "nodeName": "Sam_Finger_R_Thumb_IP",
        "parentName": "Sam_Finger_R_Thumb_MCP",
        "side": "R",
        "digit": "Thumb",
        "segment": "IP",
        "appended": true,
        "flexAxis": [
          -0.6957952158270121,
          0.7182402227891738,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943295
      }
    ]
  },
  "dario": {
    "schemaVersion": 1,
    "status": "qa-approved",
    "actorId": "dario",
    "clockId": "conclave.scene.visible.seconds",
    "originalJointNames": [
      "Root",
      "Pelvis",
      "Spine",
      "Chest",
      "Clavicle_L",
      "Upper_L",
      "Fore_L",
      "ForeTwist_L",
      "Hand_L",
      "Clavicle_R",
      "Upper_R",
      "Fore_R",
      "ForeTwist_R",
      "Hand_R",
      "Head",
      "Thigh_L",
      "Shin_L",
      "Foot_L",
      "Thigh_R",
      "Shin_R",
      "Foot_R"
    ],
    "joints": [
      {
        "nodeName": "Dario_Finger_R_Index_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Index",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9970448840394303,
          0.07682121588987673,
          0
        ],
        "safeMaxFlexRadians": 0.1308996938995747
      },
      {
        "nodeName": "Dario_Finger_R_Index_PIP",
        "parentName": "Dario_Finger_R_Index_MCP",
        "side": "R",
        "digit": "Index",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9970448840394303,
          0.07682121588987673,
          0
        ],
        "safeMaxFlexRadians": 0.20943951023931956
      },
      {
        "nodeName": "Dario_Finger_R_Index_DIP",
        "parentName": "Dario_Finger_R_Index_PIP",
        "side": "R",
        "digit": "Index",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9970448840394303,
          0.07682121588987673,
          0
        ],
        "safeMaxFlexRadians": 0.1308996938995747
      },
      {
        "nodeName": "Dario_Finger_R_Middle_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Middle",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9995400399606315,
          0.030326696415851555,
          0
        ],
        "safeMaxFlexRadians": 0.11780972450961724
      },
      {
        "nodeName": "Dario_Finger_R_Middle_PIP",
        "parentName": "Dario_Finger_R_Middle_MCP",
        "side": "R",
        "digit": "Middle",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9995400399606315,
          0.030326696415851555,
          0
        ],
        "safeMaxFlexRadians": 0.1884955592153876
      },
      {
        "nodeName": "Dario_Finger_R_Middle_DIP",
        "parentName": "Dario_Finger_R_Middle_PIP",
        "side": "R",
        "digit": "Middle",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9995400399606315,
          0.030326696415851555,
          0
        ],
        "safeMaxFlexRadians": 0.11780972450961724
      },
      {
        "nodeName": "Dario_Finger_R_Ring_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Ring",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.999101882218475,
          -0.04237250225677599,
          0
        ],
        "safeMaxFlexRadians": 0.1090830782496456
      },
      {
        "nodeName": "Dario_Finger_R_Ring_PIP",
        "parentName": "Dario_Finger_R_Ring_MCP",
        "side": "R",
        "digit": "Ring",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.999101882218475,
          -0.04237250225677599,
          0
        ],
        "safeMaxFlexRadians": 0.17453292519943292
      },
      {
        "nodeName": "Dario_Finger_R_Ring_DIP",
        "parentName": "Dario_Finger_R_Ring_PIP",
        "side": "R",
        "digit": "Ring",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.999101882218475,
          -0.04237250225677599,
          0
        ],
        "safeMaxFlexRadians": 0.1090830782496456
      },
      {
        "nodeName": "Dario_Finger_R_Little_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Little",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9926098719740803,
          -0.12134925652676935,
          0
        ],
        "safeMaxFlexRadians": 0.10471975511965977
      },
      {
        "nodeName": "Dario_Finger_R_Little_PIP",
        "parentName": "Dario_Finger_R_Little_MCP",
        "side": "R",
        "digit": "Little",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9926098719740803,
          -0.12134925652676935,
          0
        ],
        "safeMaxFlexRadians": 0.16755160819145565
      },
      {
        "nodeName": "Dario_Finger_R_Little_DIP",
        "parentName": "Dario_Finger_R_Little_PIP",
        "side": "R",
        "digit": "Little",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9926098719740803,
          -0.12134925652676935,
          0
        ],
        "safeMaxFlexRadians": 0.10471975511965977
      },
      {
        "nodeName": "Dario_Finger_R_Thumb_CMC",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Thumb",
        "segment": "CMC",
        "appended": true,
        "flexAxis": [
          0,
          1,
          0
        ],
        "safeMaxFlexRadians": 0.13962634015954636
      },
      {
        "nodeName": "Dario_Finger_R_Thumb_MCP",
        "parentName": "Dario_Finger_R_Thumb_CMC",
        "side": "R",
        "digit": "Thumb",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          0,
          1,
          0
        ],
        "safeMaxFlexRadians": 0.13962634015954636
      },
      {
        "nodeName": "Dario_Finger_R_Thumb_IP",
        "parentName": "Dario_Finger_R_Thumb_MCP",
        "side": "R",
        "digit": "Thumb",
        "segment": "IP",
        "appended": true,
        "flexAxis": [
          0,
          1,
          0
        ],
        "safeMaxFlexRadians": 0.13962634015954636
      },
      {
        "nodeName": "Dario_Finger_L_Index_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Index",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9977469970665638,
          -0.06708896961986133,
          0
        ],
        "safeMaxFlexRadians": 0.1308996938995747
      },
      {
        "nodeName": "Dario_Finger_L_Index_PIP",
        "parentName": "Dario_Finger_L_Index_MCP",
        "side": "L",
        "digit": "Index",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9977469970665638,
          -0.06708896961986133,
          0
        ],
        "safeMaxFlexRadians": 0.20943951023931953
      },
      {
        "nodeName": "Dario_Finger_L_Index_DIP",
        "parentName": "Dario_Finger_L_Index_PIP",
        "side": "L",
        "digit": "Index",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9977469970665638,
          -0.06708896961986133,
          0
        ],
        "safeMaxFlexRadians": 0.1308996938995747
      },
      {
        "nodeName": "Dario_Finger_L_Middle_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Middle",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.999937985891738,
          0.011136622951974148,
          0
        ],
        "safeMaxFlexRadians": 0.11780972450961723
      },
      {
        "nodeName": "Dario_Finger_L_Middle_PIP",
        "parentName": "Dario_Finger_L_Middle_MCP",
        "side": "L",
        "digit": "Middle",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.999937985891738,
          0.011136622951974148,
          0
        ],
        "safeMaxFlexRadians": 0.18849555921538758
      },
      {
        "nodeName": "Dario_Finger_L_Middle_DIP",
        "parentName": "Dario_Finger_L_Middle_PIP",
        "side": "L",
        "digit": "Middle",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.999937985891738,
          0.011136622951974148,
          0
        ],
        "safeMaxFlexRadians": 0.11780972450961723
      },
      {
        "nodeName": "Dario_Finger_L_Ring_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Ring",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9948841446128841,
          0.10102246679768787,
          0
        ],
        "safeMaxFlexRadians": 0.1090830782496456
      },
      {
        "nodeName": "Dario_Finger_L_Ring_PIP",
        "parentName": "Dario_Finger_L_Ring_MCP",
        "side": "L",
        "digit": "Ring",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9948841446128841,
          0.10102246679768787,
          0
        ],
        "safeMaxFlexRadians": 0.17453292519943295
      },
      {
        "nodeName": "Dario_Finger_L_Ring_DIP",
        "parentName": "Dario_Finger_L_Ring_PIP",
        "side": "L",
        "digit": "Ring",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9948841446128841,
          0.10102246679768787,
          0
        ],
        "safeMaxFlexRadians": 0.1090830782496456
      },
      {
        "nodeName": "Dario_Finger_L_Little_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Little",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9798641324145886,
          0.19966542516771763,
          0
        ],
        "safeMaxFlexRadians": 0.10471975511965977
      },
      {
        "nodeName": "Dario_Finger_L_Little_PIP",
        "parentName": "Dario_Finger_L_Little_MCP",
        "side": "L",
        "digit": "Little",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9798641324145886,
          0.19966542516771763,
          0
        ],
        "safeMaxFlexRadians": 0.16755160819145565
      },
      {
        "nodeName": "Dario_Finger_L_Little_DIP",
        "parentName": "Dario_Finger_L_Little_PIP",
        "side": "L",
        "digit": "Little",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9798641324145886,
          0.19966542516771763,
          0
        ],
        "safeMaxFlexRadians": 0.10471975511965977
      },
      {
        "nodeName": "Dario_Finger_L_Thumb_CMC",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Thumb",
        "segment": "CMC",
        "appended": true,
        "flexAxis": [
          0,
          -1,
          0
        ],
        "safeMaxFlexRadians": 0.13962634015954636
      },
      {
        "nodeName": "Dario_Finger_L_Thumb_MCP",
        "parentName": "Dario_Finger_L_Thumb_CMC",
        "side": "L",
        "digit": "Thumb",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          0,
          -1,
          0
        ],
        "safeMaxFlexRadians": 0.13962634015954636
      },
      {
        "nodeName": "Dario_Finger_L_Thumb_IP",
        "parentName": "Dario_Finger_L_Thumb_MCP",
        "side": "L",
        "digit": "Thumb",
        "segment": "IP",
        "appended": true,
        "flexAxis": [
          0,
          -1,
          0
        ],
        "safeMaxFlexRadians": 0.13962634015954636
      }
    ]
  },
  "elon": {
    "schemaVersion": 1,
    "actorId": "elon",
    "clockId": "conclave.scene.visible.seconds",
    "originalJointNames": [
      "Root",
      "Pelvis",
      "Spine",
      "Chest",
      "Clavicle_L",
      "Upper_L",
      "Fore_L",
      "ForeTwist_L",
      "Hand_L",
      "Clavicle_R",
      "Upper_R",
      "Fore_R",
      "ForeTwist_R",
      "Hand_R",
      "Head",
      "Thigh_L",
      "Shin_L",
      "Foot_L",
      "Thigh_R",
      "Shin_R",
      "Foot_R"
    ],
    "status": "qa-approved",
    "joints": [
      {
        "nodeName": "Elon_Finger_R_Index_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Index",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9860985318555946,
          0.1661616245474291,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Elon_Finger_R_Index_PIP",
        "parentName": "Elon_Finger_R_Index_MCP",
        "side": "R",
        "digit": "Index",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9860985318555946,
          0.1661616245474291,
          0
        ],
        "safeMaxFlexRadians": 0.06981317007977318
      },
      {
        "nodeName": "Elon_Finger_R_Index_DIP",
        "parentName": "Elon_Finger_R_Index_PIP",
        "side": "R",
        "digit": "Index",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9860985318555946,
          0.1661616245474291,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Elon_Finger_R_Middle_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Middle",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9757487994268366,
          0.21889330829672954,
          0
        ],
        "safeMaxFlexRadians": 0.03054326190990076
      },
      {
        "nodeName": "Elon_Finger_R_Middle_PIP",
        "parentName": "Elon_Finger_R_Middle_MCP",
        "side": "R",
        "digit": "Middle",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9757487994268366,
          0.21889330829672954,
          0
        ],
        "safeMaxFlexRadians": 0.048869219055841226
      },
      {
        "nodeName": "Elon_Finger_R_Middle_DIP",
        "parentName": "Elon_Finger_R_Middle_PIP",
        "side": "R",
        "digit": "Middle",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9757487994268366,
          0.21889330829672954,
          0
        ],
        "safeMaxFlexRadians": 0.03054326190990076
      },
      {
        "nodeName": "Elon_Finger_R_Ring_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Ring",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9905144929633325,
          0.13740829388938805,
          0
        ],
        "safeMaxFlexRadians": 0.021816615649929122
      },
      {
        "nodeName": "Elon_Finger_R_Ring_PIP",
        "parentName": "Elon_Finger_R_Ring_MCP",
        "side": "R",
        "digit": "Ring",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9905144929633325,
          0.13740829388938805,
          0
        ],
        "safeMaxFlexRadians": 0.034906585039886584
      },
      {
        "nodeName": "Elon_Finger_R_Ring_DIP",
        "parentName": "Elon_Finger_R_Ring_PIP",
        "side": "R",
        "digit": "Ring",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9905144929633325,
          0.13740829388938805,
          0
        ],
        "safeMaxFlexRadians": 0.021816615649929122
      },
      {
        "nodeName": "Elon_Finger_R_Little_MCP",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Little",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9998636301924404,
          -0.016514267116485733,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943292
      },
      {
        "nodeName": "Elon_Finger_R_Little_PIP",
        "parentName": "Elon_Finger_R_Little_MCP",
        "side": "R",
        "digit": "Little",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9998636301924404,
          -0.016514267116485733,
          0
        ],
        "safeMaxFlexRadians": 0.02792526803190927
      },
      {
        "nodeName": "Elon_Finger_R_Little_DIP",
        "parentName": "Elon_Finger_R_Little_PIP",
        "side": "R",
        "digit": "Little",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9998636301924404,
          -0.016514267116485733,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943292
      },
      {
        "nodeName": "Elon_Finger_R_Thumb_CMC",
        "parentName": "Hand_R",
        "side": "R",
        "digit": "Thumb",
        "segment": "CMC",
        "appended": true,
        "flexAxis": [
          0,
          1,
          0
        ],
        "safeMaxFlexRadians": 0.05235987755982988
      },
      {
        "nodeName": "Elon_Finger_R_Thumb_MCP",
        "parentName": "Elon_Finger_R_Thumb_CMC",
        "side": "R",
        "digit": "Thumb",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          0,
          1,
          0
        ],
        "safeMaxFlexRadians": 0.05235987755982988
      },
      {
        "nodeName": "Elon_Finger_R_Thumb_IP",
        "parentName": "Elon_Finger_R_Thumb_MCP",
        "side": "R",
        "digit": "Thumb",
        "segment": "IP",
        "appended": true,
        "flexAxis": [
          0,
          1,
          0
        ],
        "safeMaxFlexRadians": 0.05235987755982988
      },
      {
        "nodeName": "Elon_Finger_L_Index_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Index",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9862394197266375,
          -0.1653233406910996,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Elon_Finger_L_Index_PIP",
        "parentName": "Elon_Finger_L_Index_MCP",
        "side": "L",
        "digit": "Index",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9862394197266375,
          -0.1653233406910996,
          0
        ],
        "safeMaxFlexRadians": 0.06981317007977318
      },
      {
        "nodeName": "Elon_Finger_L_Index_DIP",
        "parentName": "Elon_Finger_L_Index_PIP",
        "side": "L",
        "digit": "Index",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9862394197266375,
          -0.1653233406910996,
          0
        ],
        "safeMaxFlexRadians": 0.04363323129985824
      },
      {
        "nodeName": "Elon_Finger_L_Middle_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Middle",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9867892738215415,
          -0.16200904008960326,
          0
        ],
        "safeMaxFlexRadians": 0.03054326190990076
      },
      {
        "nodeName": "Elon_Finger_L_Middle_PIP",
        "parentName": "Elon_Finger_L_Middle_MCP",
        "side": "L",
        "digit": "Middle",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9867892738215415,
          -0.16200904008960326,
          0
        ],
        "safeMaxFlexRadians": 0.048869219055841226
      },
      {
        "nodeName": "Elon_Finger_L_Middle_DIP",
        "parentName": "Elon_Finger_L_Middle_PIP",
        "side": "L",
        "digit": "Middle",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9867892738215415,
          -0.16200904008960326,
          0
        ],
        "safeMaxFlexRadians": 0.03054326190990076
      },
      {
        "nodeName": "Elon_Finger_L_Ring_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Ring",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9936553363467774,
          -0.11246809569639103,
          0
        ],
        "safeMaxFlexRadians": 0.021816615649929122
      },
      {
        "nodeName": "Elon_Finger_L_Ring_PIP",
        "parentName": "Elon_Finger_L_Ring_MCP",
        "side": "L",
        "digit": "Ring",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9936553363467774,
          -0.11246809569639103,
          0
        ],
        "safeMaxFlexRadians": 0.034906585039886584
      },
      {
        "nodeName": "Elon_Finger_L_Ring_DIP",
        "parentName": "Elon_Finger_L_Ring_PIP",
        "side": "L",
        "digit": "Ring",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9936553363467774,
          -0.11246809569639103,
          0
        ],
        "safeMaxFlexRadians": 0.021816615649929122
      },
      {
        "nodeName": "Elon_Finger_L_Little_MCP",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Little",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          -0.9977638756913503,
          0.06683747725173102,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943292
      },
      {
        "nodeName": "Elon_Finger_L_Little_PIP",
        "parentName": "Elon_Finger_L_Little_MCP",
        "side": "L",
        "digit": "Little",
        "segment": "PIP",
        "appended": true,
        "flexAxis": [
          -0.9977638756913503,
          0.06683747725173102,
          0
        ],
        "safeMaxFlexRadians": 0.02792526803190927
      },
      {
        "nodeName": "Elon_Finger_L_Little_DIP",
        "parentName": "Elon_Finger_L_Little_PIP",
        "side": "L",
        "digit": "Little",
        "segment": "DIP",
        "appended": true,
        "flexAxis": [
          -0.9977638756913503,
          0.06683747725173102,
          0
        ],
        "safeMaxFlexRadians": 0.017453292519943292
      },
      {
        "nodeName": "Elon_Finger_L_Thumb_CMC",
        "parentName": "Hand_L",
        "side": "L",
        "digit": "Thumb",
        "segment": "CMC",
        "appended": true,
        "flexAxis": [
          0,
          -1,
          0
        ],
        "safeMaxFlexRadians": 0.05235987755982988
      },
      {
        "nodeName": "Elon_Finger_L_Thumb_MCP",
        "parentName": "Elon_Finger_L_Thumb_CMC",
        "side": "L",
        "digit": "Thumb",
        "segment": "MCP",
        "appended": true,
        "flexAxis": [
          0,
          -1,
          0
        ],
        "safeMaxFlexRadians": 0.05235987755982988
      },
      {
        "nodeName": "Elon_Finger_L_Thumb_IP",
        "parentName": "Elon_Finger_L_Thumb_MCP",
        "side": "L",
        "digit": "Thumb",
        "segment": "IP",
        "appended": true,
        "flexAxis": [
          0,
          -1,
          0
        ],
        "safeMaxFlexRadians": 0.05235987755982988
      }
    ]
  }
};
