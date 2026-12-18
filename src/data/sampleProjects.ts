import type { SampleProject, UploadedImage } from '../types/workbench';

export const SAMPLE_PROJECTS: SampleProject[] = [
  {
    id: 'pump_station',
    name: 'Pump Station Interlock',
    subtitle: 'Divide-by-zero, missing seal-in & unguarded transition · AB ST / L5X',
    defaultPlantNames: 'Riverside Lift Station #4, North Basin SCADA',
    defaultTagPrefixes: 'RLS4_, WB4_',
    sourceVendor: 'allen_bradley',
    targetVendor: 'siemens_scl',
    files: {
      logic_review: {
        notes:
          'Structured Text routine with divide-by-zero risk, missing seal-in latch, unguarded transition, IP addresses, and operator emails.',
        artifacts: [
          {
            fileName: 'RLS4_PumpControl_Main.st',
            role: 'logic',
            content: `(* =========================================================================
   Facility: Riverside Lift Station #4 - North Basin SCADA
   Controller IP: 10.42.18.105 | Remote Gateway: 192.168.140.22
   Controls Lead: ops.lead@riverside-water.example
   Routine: WetWell_Pump_Interlock (Studio 5000 Structured Text)
   ========================================================================= *)

// Rung 1 / Line 9: Emergency Stop Status Read (Standard logic permissive)
IF NOT RLS4_ESTOP_OK THEN
    RLS4_PUMP1_CMD := FALSE;
    RLS4_PUMP2_CMD := FALSE;
    RLS4_SYSTEM_READY := FALSE;
ELSE
    RLS4_SYSTEM_READY := TRUE;
END_IF;

// Rung 2 / Line 18: Wet-Well Level Scaling & Average Flow Calculation
RLS4_LEVEL_FT := (INT_TO_REAL(WB4_AI_LEVEL_RAW) - 4000.0) / 16000.0 * 15.0;
// BUG (Divide-by-Zero): RLS4_ACTIVE_PUMPS can be 0 when both pumps are stopped!
RLS4_AVG_FLOW_PER_PUMP := RLS4_TOTAL_FLOW_GPM / INT_TO_REAL(RLS4_ACTIVE_PUMPS);

// Rung 3 / Line 23: Lead Pump Manual Start (Missing Seal-In!)
// BUG (Missing Seal-In): Momentary HMI/PB start drops out immediately on release
IF RLS4_PUMP1_HOA_HAND AND RLS4_PB_P1_START AND RLS4_SYSTEM_READY THEN
    RLS4_PUMP1_CMD := TRUE;
ELSE
    RLS4_PUMP1_CMD := FALSE;
END_IF;

// Rung 4 / Line 31: Auto Lead/Lag Transition
IF RLS4_LEVEL_FT >= 8.5 AND NOT RLS4_LOW_LEVEL_CUTOFF AND RLS4_PUMP1_HOA_AUTO THEN
    RLS4_PUMP1_CMD := TRUE;
END_IF;

// BUG (Unguarded Transition): Jumps directly to Lag Pump Run without checking RLS4_SYSTEM_READY,
// HOA Auto, or discharge valve open permissive!
IF RLS4_LEVEL_FT >= 11.5 OR WB4_PUMP1_FAIL_TO_START THEN
    RLS4_PUMP2_CMD := TRUE;
END_IF;

// Rung 5 / Line 41: Pump 1 Fail-to-Start Timer
TONR_P1_FTS(IN := RLS4_PUMP1_CMD AND NOT RLS4_PUMP1_AUX_RUN, PT := T#5S);
IF TONR_P1_FTS.Q THEN
    WB4_PUMP1_FAIL_TO_START := TRUE;
END_IF;`,
          },
        ],
      },
      tag_audit: {
        notes:
          'Exported Studio 5000 / SCADA tag list with duplicate I/O addresses, orphaned tags, and missing descriptions.',
        artifacts: [
          {
            fileName: 'RLS4_Controller_Tags.csv',
            role: 'tags',
            content: `TagName,DataType,Address_Or_Alias,Scope,Description,UsedInLogic
RLS4_ESTOP_OK,BOOL,Local:1:I.Data.0,Controller,Hardwired Safety Relay Status (10.42.18.105),Yes
RLS4_PUMP1_CMD,BOOL,Local:2:O.Data.0,Controller,Pump 1 VFD Run Command,Yes
RLS4_PUMP2_CMD,BOOL,Local:2:O.Data.1,Controller,Pump 2 VFD Run Command,Yes
RLS4_PUMP1_AUX_RUN,BOOL,Local:1:I.Data.1,Controller,Pump 1 Aux Contactor Feedback,Yes
pump1_aux_dup,BOOL,Local:1:I.Data.1,MainProgram,,No
WB4_AI_LEVEL_RAW,INT,Local:3:I.Ch0Data,Controller,Wet Well Ultrasonic Level 4-20mA,Yes
RLS4_LEVEL_FT,REAL,,MainProgram,Scaled Wet Well Level in Feet,Yes
RLS4_ACTIVE_PUMPS,INT,,MainProgram,,Yes
RLS4_SPARE_VALVE_04,BOOL,Local:2:O.Data.7,Controller,Reserved future discharge valve,No
RLS4_TEMP_DEBUG_BIT,BOOL,,MainProgram,Commissioning bypass flag left in tag db,No
WB4_PUMP1_FAIL_TO_START,BOOL,,Controller,Pump 1 FTS Alarm Latch,Yes
RLS4_HIGH_HIGH_ALM,BOOL,,Controller,Notify scada-alerts@riverside-water.example via 192.168.140.22,No`,
          },
        ],
      },
      hmi_alarm: {
        notes:
          'SCADA alarm configuration for Riverside Lift Station #4 exhibiting priority inflation and chattering.',
        artifacts: [
          {
            fileName: 'RLS4_Alarm_Config.csv',
            role: 'alarm_csv',
            content: `AlarmID,TagName,Priority,Category,Delay_Sec,Deadband,Message,AutoAck
ALM-101,RLS4_ESTOP_OK,Critical,Safety,0,0,"EMERGENCY STOP TRIPPED AT RIVERSIDE LIFT STATION #4",No
ALM-102,RLS4_PUMP1_CMD,High,Status,0,0,"PUMP 1 STARTED (NOTIFY ops.lead@riverside-water.example)",Yes
ALM-103,RLS4_PUMP2_CMD,High,Status,0,0,"PUMP 2 STARTED",Yes
ALM-104,RLS4_LEVEL_FT,Critical,Process,0,0.0,"WET WELL LEVEL HIGH >= 8.5 FT",No
ALM-105,RLS4_LEVEL_FT,Critical,Process,0,0.0,"WET WELL LEVEL HIGH-HIGH >= 11.5 FT",No
ALM-106,WB4_PUMP1_FAIL_TO_START,Critical,Equipment,0,0,"PUMP 1 FAIL TO START",No
ALM-107,RLS4_LOW_LEVEL_CUTOFF,High,Equipment,0,0,"PUMP DRY RUN LOW LEVEL CUTOFF",No
ALM-108,RLS4_COMMS_HEARTBEAT,Critical,Network,0,0,"MODBUS GATEWAY 192.168.140.22 HEARTBEAT TOGGLE",Yes`,
          },
        ],
      },
      cross_vendor: {
        notes:
          'Allen-Bradley Studio 5000 Structured Text with Rockwell AOI/TONR dependencies for migration analysis.',
        artifacts: [
          {
            fileName: 'RLS4_LeadLag_Block.st',
            role: 'logic',
            content: `(* Allen-Bradley Studio 5000 Structured Text
   Station: Riverside Lift Station #4 | PLC: 10.42.18.105 *)
IF RLS4_AUTO_MODE AND NOT RLS4_FAULT_ACTIVE THEN
    RLS4_TON_LEAD_DELAY.PRE := 3000; // AB millisecond preset
    RLS4_TON_LEAD_DELAY.TimerEnable := (RLS4_LEVEL_FT >= 8.5);
    TONR(RLS4_TON_LEAD_DELAY);

    IF RLS4_TON_LEAD_DELAY.DN THEN
        RLS4_PUMP1_CMD := 1;
    END_IF;
ELSE
    RLS4_TON_LEAD_DELAY.Reset := 1;
    TONR(RLS4_TON_LEAD_DELAY);
    RLS4_PUMP1_CMD := 0;
END_IF;

// Rockwell-specific MSG instruction & 1756-IF8 raw count scaling (4000..20000)
RLS4_FLOW_GPM := (INT_TO_REAL(WB4_AI_FLOW) - 4000.0) * (1200.0 / 16000.0);
RLS4_AVG_FLOW := RLS4_FLOW_GPM / INT_TO_REAL(RLS4_ACTIVE_PUMPS);`,
          },
        ],
      },
      troubleshooter: {
        notes:
          'Combined Historian/Alarm CSV + Pump Station ST logic for diagnosing an unscheduled wet-well high-level trip.',
        artifacts: [
          {
            fileName: 'RLS4_Historian_Alarms.csv',
            role: 'alarm_csv',
            content: `Timestamp,TagName,Value,EventType,Message
2026-12-17T02:14:01Z,RLS4_LEVEL_FT,8.52,Process,Wet well reached lead start setpoint (10.42.18.105)
2026-12-17T02:14:02Z,RLS4_PUMP1_CMD,1,Command,Lead Pump 1 start issued
2026-12-17T02:14:07Z,WB4_PUMP1_FAIL_TO_START,1,Alarm,Pump 1 Fail-to-Start latched after 5s
2026-12-17T02:14:07Z,RLS4_PUMP2_CMD,1,Command,Lag Pump 2 started via fail-over
2026-12-17T02:14:09Z,RLS4_ACTIVE_PUMPS,0,Status,Aux feedbacks both 0 during VFD ramp
2026-12-17T02:14:09Z,PLC_MINOR_FAULT,4,Fault,Divide-by-zero trap in WetWell_Pump_Interlock`,
          },
          {
            fileName: 'RLS4_PumpControl_Main.st',
            role: 'logic',
            content: `// WetWell_Pump_Interlock (Riverside Lift Station #4)
IF NOT RLS4_ESTOP_OK THEN
    RLS4_PUMP1_CMD := FALSE;
    RLS4_PUMP2_CMD := FALSE;
    RLS4_SYSTEM_READY := FALSE;
ELSE
    RLS4_SYSTEM_READY := TRUE;
END_IF;

RLS4_AVG_FLOW_PER_PUMP := RLS4_TOTAL_FLOW_GPM / INT_TO_REAL(RLS4_ACTIVE_PUMPS);

IF RLS4_LEVEL_FT >= 8.5 AND NOT RLS4_LOW_LEVEL_CUTOFF AND RLS4_PUMP1_HOA_AUTO THEN
    RLS4_PUMP1_CMD := TRUE;
END_IF;

IF RLS4_LEVEL_FT >= 11.5 OR WB4_PUMP1_FAIL_TO_START THEN
    RLS4_PUMP2_CMD := TRUE; // Unguarded failover
END_IF;

TONR_P1_FTS(IN := RLS4_PUMP1_CMD AND NOT RLS4_PUMP1_AUX_RUN, PT := T#5S);
IF TONR_P1_FTS.Q THEN
    WB4_PUMP1_FAIL_TO_START := TRUE;
END_IF;`,
          },
        ],
      },
      sop_fds: {
        notes:
          'Control narrative & logic excerpt to generate commissioning checklist, FDS summary, and scenario test table.',
        artifacts: [
          {
            fileName: 'RLS4_PumpStation_FDS_Input.st',
            role: 'logic',
            content: `(* Control Logic: Riverside Lift Station #4 Duplex Sewage Pumps
   HMI IP: 10.42.18.110 | PLC IP: 10.42.18.105 | Contact: ops.lead@riverside-water.example *)
// Lead Start 8.5 ft, Lag Start 11.5 ft, All Stop 2.5 ft, Dry-run cutoff 1.2 ft
IF NOT RLS4_ESTOP_OK OR RLS4_DRY_RUN_TRIP THEN
    RLS4_PUMP1_RUN := FALSE;
    RLS4_PUMP2_RUN := FALSE;
ELSIF RLS4_HOA_P1_AUTO THEN
    IF RLS4_LEVEL_FT >= 8.5 THEN RLS4_PUMP1_RUN := TRUE; END_IF;
    IF RLS4_LEVEL_FT <= 2.5 THEN RLS4_PUMP1_RUN := FALSE; END_IF;
END_IF;

IF RLS4_LEVEL_FT >= 11.5 AND RLS4_ESTOP_OK AND NOT RLS4_DRY_RUN_TRIP THEN
    RLS4_PUMP2_RUN := TRUE;
ELSIF RLS4_LEVEL_FT <= 3.0 THEN
    RLS4_PUMP2_RUN := FALSE;
END_IF;

IF RLS4_P1_SEAL_LEAK OR RLS4_P1_OVERTEMP THEN
    RLS4_P1_FAULT_LATCH := TRUE;
    RLS4_PUMP1_RUN := FALSE;
END_IF;`,
          },
        ],
      },
    },
  },
  {
    id: 'conveyor_jam',
    name: 'Conveyor Jam Logic',
    subtitle: 'Timer/one-shot & scan-order bugs · Siemens SCL / IEC ST',
    defaultPlantNames: 'Bldg 7 Packaging Line 3, Midwest Bottling Plant',
    defaultTagPrefixes: 'PKG3_, CNV_',
    sourceVendor: 'siemens_scl',
    targetVendor: 'allen_bradley',
    files: {
      logic_review: {
        notes:
          'Siemens SCL conveyor jam block with one-shot edge-trigger misuse, scan-order race condition, and unconditional coil overwrite.',
        artifacts: [
          {
            fileName: 'FB_ConveyorJamMonitor.scl',
            role: 'logic',
            content: `FUNCTION_BLOCK "FB_ConveyorJamMonitor"
// Facility: Bldg 7 Packaging Line 3 (Midwest Bottling Plant)
// PLC Profinet IP: 172.20.15.40 | Maint Contact: line3.maint@midwestbottling.example
VAR_INPUT
    PKG3_StartPB : Bool;
    PKG3_StopPB : Bool;
    PKG3_EStopOK : Bool;
    CNV_PhotoEye_Discharge : Bool;
    PKG3_DownstreamReady : Bool;
    PKG3_FaultResetPB : Bool;
END_VAR
VAR_OUTPUT
    CNV_Motor_Run : Bool;
    CNV_Jam_Alarm : Bool;
    CNV_BoxCount : DInt;
END_VAR
VAR
    tJamDebounce : TON_TIME;
    rTrigBox : R_TRIG;
    bLatchedRun : Bool;
    bScanResetPulse : Bool;
END_VAR
BEGIN
    // BUG (Scan-Order): bScanResetPulse is evaluated here BEFORE it is assigned on Line 42!
    IF #bScanResetPulse THEN
        #CNV_Jam_Alarm := FALSE;
    END_IF;

    // Start/Stop Latch
    IF #PKG3_StartPB AND #PKG3_EStopOK THEN
        #bLatchedRun := TRUE;
    END_IF;
    IF #PKG3_StopPB OR NOT #PKG3_EStopOK THEN
        #bLatchedRun := FALSE;
    END_IF;

    // BUG (Timer / One-Shot): Calling R_TRIG inside an IF branch misses falling edges!
    IF #CNV_Motor_Run THEN
        #rTrigBox(CLK := #CNV_PhotoEye_Discharge);
        IF #rTrigBox.Q THEN
            #CNV_BoxCount := #CNV_BoxCount + 1;
        END_IF;
    END_IF;

    // Line 38: Jam timer runs even when motor is stopped; alarm does not stop motor
    #tJamDebounce(IN := #CNV_PhotoEye_Discharge, PT := T#3500ms);
    IF #tJamDebounce.Q THEN
        #CNV_Jam_Alarm := TRUE;
    END_IF;

    // Line 42: Assigned AFTER being read on Line 22 (dead/delayed 1-scan reset)
    #bScanResetPulse := #PKG3_FaultResetPB AND NOT #CNV_PhotoEye_Discharge;

    // Line 45: Downstream interlock & destructive overwrite
    #CNV_Motor_Run := #bLatchedRun AND #PKG3_EStopOK AND #PKG3_DownstreamReady;
    IF "DB_Maint".PKG3_Bypass_Downstream THEN
        #CNV_Motor_Run := TRUE; // Overrides EStopOK!
    END_IF;
END_FUNCTION_BLOCK`,
          },
        ],
      },
      tag_audit: {
        notes:
          'Profinet I/O and HMI tag table with address collisions, missing descriptions, and orphaned FAT tags.',
        artifacts: [
          {
            fileName: 'PKG3_Conveyor_IO_Map.csv',
            role: 'tags',
            content: `Symbol,DataType,LogicalAddress,Comment,Retention
PKG3_StartPB,Bool,%I0.0,Infeed Start Pushbutton,Non-Retain
PKG3_StopPB,Bool,%I0.1,Infeed Stop Pushbutton,Non-Retain
PKG3_EStopOK,Bool,%I0.2,Safety Relay Status Bit (172.20.15.40),Non-Retain
CNV_PhotoEye_Infeed,Bool,%I0.3,Infeed Box Sensor,Non-Retain
CNV_PhotoEye_Discharge,Bool,%I0.4,Discharge Box Sensor,Non-Retain
CNV_PhotoEye_Spare,Bool,%I0.4,DUPLICATE ADDRESS %I0.4,Non-Retain
CNV_Motor_Run,Bool,%Q0.0,VFD Forward Run Coil,Non-Retain
CNV_Jam_Alarm,Bool,%M10.0,Conveyor Jam Fault Bit,Retain
CNV_Jam_Alarm_HMI,Bool,%M10.1,,Non-Retain
TempTestBool,Bool,%M250.7,Debug bit from FAT,Non-Retain`,
          },
        ],
      },
      hmi_alarm: {
        notes:
          'HMI alarm list for Bldg 7 Packaging Line 3 with duplicate alarms, 0ms debounce, and status messages configured as alarms.',
        artifacts: [
          {
            fileName: 'PKG3_Line3_Alarms.csv',
            role: 'alarm_csv',
            content: `ID,TriggerTag,Class,Severity,DelayMs,DisplayText,Latch
A01,CNV_Jam_Alarm,Fault,Critical,0,"CONVEYOR JAM DETECTED",True
A02,CNV_PhotoEye_Discharge,Warning,High,0,"DISCHARGE PHOTOEYE BLOCKED",False
A03,PKG3_DownstreamReady,Warning,High,0,"DOWNSTREAM NOT READY",False
A04,PKG3_EStopOK,Safety,Critical,0,"LINE 3 E-STOP ACTIVE",True
A05,CNV_VFD_Fault,Fault,Critical,0,"FAULT 441 ON DRIVE 172.20.15.40",True
A06,CNV_Case_Count_Pulse,Info,High,0,"CASE COUNTED AT DISCHARGE",False`,
          },
        ],
      },
      cross_vendor: {
        notes:
          'Siemens TIA Portal SCL conveyor zone block ready to convert to Allen-Bradley Studio 5000 ST.',
        artifacts: [
          {
            fileName: 'FB_Conveyor_Zone_SCL.scl',
            role: 'logic',
            content: `// Siemens TIA Portal SCL - Bldg 7 Packaging Line 3
// PLC IP: 172.20.15.40
#tStartDelay(IN := #PKG3_StartPermissive AND NOT #CNV_JamFault,
             PT := T#2s500ms);
#rTrigCount(CLK := #CNV_PhotoEye_Discharge);
IF #rTrigCount.Q THEN
    #CNV_BoxCounter := #CNV_BoxCounter + 1;
END_IF;

IF #tStartDelay.Q AND #PKG3_DownstreamReady THEN
    #CNV_DriveRun := TRUE;
    #CNV_SpeedRef := INT_TO_REAL(#PKG3_TargetRPM) * 0.5;
ELSE
    #CNV_DriveRun := FALSE;
    #CNV_SpeedRef := 0.0;
END_IF;`,
          },
        ],
      },
      troubleshooter: {
        notes:
          'Historian/Alarm CSV + Siemens SCL conveyor block showing a line stop where jam alarm fails to clear and box counter miscounts.',
        artifacts: [
          {
            fileName: 'PKG3_Line3_Stop_Log.csv',
            role: 'alarm_csv',
            content: `Timestamp,TagName,Value,EventType,Message
2026-12-17T08:41:10Z,PKG3_DownstreamReady,0,Status,Case packer paused downstream
2026-12-17T08:41:11Z,CNV_Motor_Run,0,Command,Transfer conveyor stopped
2026-12-17T08:41:15Z,CNV_Jam_Alarm,1,Alarm,Conveyor Jam Detected (Discharge PE blocked while stopped!)
2026-12-17T08:42:02Z,PKG3_FaultResetPB,1,Operator,Operator pressed Fault Reset PB
2026-12-17T08:42:03Z,CNV_Jam_Alarm,1,Alarm,Jam alarm remained latched on reset scan`,
          },
          {
            fileName: 'FB_ConveyorJamMonitor.scl',
            role: 'logic',
            content: `// Bldg 7 Packaging Line 3 - FB_ConveyorJamMonitor
IF #bScanResetPulse THEN
    #CNV_Jam_Alarm := FALSE;
END_IF;

#tJamDebounce(IN := #CNV_PhotoEye_Discharge, PT := T#3500ms);
IF #tJamDebounce.Q THEN
    #CNV_Jam_Alarm := TRUE;
END_IF;

#bScanResetPulse := #PKG3_FaultResetPB AND NOT #CNV_PhotoEye_Discharge;
#CNV_Motor_Run := #bLatchedRun AND #PKG3_EStopOK AND #PKG3_DownstreamReady;`,
          },
        ],
      },
      sop_fds: {
        notes:
          'Conveyor transfer sequence for generating FDS summary, commissioning checklist, and scenario test table.',
        artifacts: [
          {
            fileName: 'PKG3_Transfer_Conveyor_Logic.scl',
            role: 'logic',
            content: `// Bldg 7 Packaging Line 3 - Case Transfer Conveyor (172.20.15.40)
IF NOT #PKG3_EStopOK OR #CNV_VFD_Trip THEN
    #CNV_Motor_Run := FALSE;
    #CNV_Faulted := TRUE;
ELSIF #PKG3_AutoMode AND #PKG3_DownstreamReady AND NOT #CNV_Jam_Alarm THEN
    #CNV_Motor_Run := TRUE;
ELSE
    #CNV_Motor_Run := FALSE;
END_IF;

#tJamTimer(IN := #CNV_Motor_Run AND #CNV_PhotoEye_Discharge, PT := T#3500ms);
IF #tJamTimer.Q THEN
    #CNV_Jam_Alarm := TRUE;
END_IF;`,
          },
        ],
      },
    },
  },
  {
    id: 'safety_estop',
    name: 'Safety E-Stop Sample',
    subtitle: 'Class="Safety" / SF_EStop automatic exclusion demo · GuardLogix & PLCopen',
    defaultPlantNames: 'Cell 4 Robotic Palletizer, West Assembly Annex',
    defaultTagPrefixes: 'CELL4_, PAL_',
    sourceVendor: 'codesys',
    targetVendor: 'twincat',
    files: {
      logic_review: {
        notes:
          'Mixed project containing both a Safety-rated L5X/PLCopen POU (Class="Safety", SF_EStop, GuardLogix) and a Standard POU reading the safety status bit.',
        artifacts: [
          {
            fileName: 'Cell4_Mixed_Safety_And_Standard.xml',
            role: 'logic',
            content: `<?xml version="1.0" encoding="UTF-8"?>
<RSLogix5000Content TargetName="Cell4_Controller" ProcessorType="1756-L73S GuardLogix">
  <!-- Safety Program: Automatically detected and excluded by RungLab Safety Logic Guard -->
  <Program Name="Safety_EStop_Zone4" Class="Safety">
    <Routines>
      <Routine Name="S_EStop_Main" Type="FBD">
        <Text>
          SF_EStop_Cell4(
            Activate := TRUE,
            S_EStopIn := S_I_EStop_ChA AND S_I_EStop_ChB,
            S_AutoReset := FALSE,
            Reset := Std_SafetyReset_PB,
            Ready => S_Ready,
            S_EStopOut => Safety_EStop_OK
          );
          F_ESTOP_ZoneMonitor(IN := Safety_EStop_OK, ACK := Std_SafetyReset_PB);
        </Text>
      </Routine>
    </Routines>
  </Program>

  <!-- Standard Program: Retained and flagged because it reads safety status bit Safety_EStop_OK -->
  <Program Name="Standard_Palletizer_Seq" Class="Standard">
    <Routines>
      <Routine Name="Main_Conveyor_Seq" Type="ST">
        <Text>
          // Standard routine reads Safety_EStop_OK status bit from safety task
          // Controller IP: 10.88.12.50 | Contact: controls@westannex.example
          IF NOT Safety_EStop_OK THEN
              CELL4_INFEED_RUN := FALSE;
              PAL_ROBOT_START := FALSE;
              CELL4_FAULT_CODE := 901;
          ELSIF CELL4_AUTO_MODE AND CELL4_PALLET_PRESENT THEN
              CELL4_INFEED_RUN := TRUE;
              // Potential bug: PAL_ROBOT_START never clears when CELL4_AUTO_MODE drops
              PAL_ROBOT_START := TRUE;
          END_IF;
        </Text>
      </Routine>
    </Routines>
  </Program>
</RSLogix5000Content>`,
          },
        ],
      },
      tag_audit: {
        notes:
          'Tag export mixing safety-rated GuardLogix/TwinSAFE rows and standard cell tags.',
        artifacts: [
          {
            fileName: 'Cell4_Tags_Export.csv',
            role: 'tags',
            content: `TagName,DataType,Address,Class,Description
S_I_EStop_ChA,SAFEBOOL,Local:4:I.Pt00.Data,Class="Safety",Dual-channel E-Stop Channel A (GuardLogix)
S_I_EStop_ChB,SAFEBOOL,Local:4:I.Pt01.Data,Class="Safety",Dual-channel E-Stop Channel B (TwinSAFE EL1904)
Safety_EStop_OK,BOOL,Safety_Tag_Map.0,Standard,Read-only safety status bit from SF_EStop
CELL4_INFEED_RUN,BOOL,Local:2:O.Data.0,Standard,Infeed Conveyor Motor Run
CELL4_PALLET_PRESENT,BOOL,Local:1:I.Data.3,Standard,Pallet In Position Sensor
CELL4_PALLET_SPARE,BOOL,Local:1:I.Data.3,Standard,Duplicate address collision on Local:1:I.Data.3
PAL_TEMP_FORCE,BOOL,,Standard,,Unused commissioning tag`,
          },
        ],
      },
      hmi_alarm: {
        notes:
          'Alarm config including safety-rated blocks and standard cell alarms.',
        artifacts: [
          {
            fileName: 'Cell4_Alarms.csv',
            role: 'alarm_csv',
            content: `AlarmID,TagName,Class,Priority,DelaySec,Message
ALM-01,F_ESTOP_Zone4,Class="Safety",Critical,0,"SAFETY E-STOP CHANNEL FAULT (GUARDLOGIX)"
ALM-02,Safety_EStop_OK,Standard,Critical,0,"CELL 4 E-STOP TRIPPED - RESET REQUIRED"
ALM-03,CELL4_INFEED_RUN,Standard,High,0,"INFEED CONVEYOR RUNNING"
ALM-04,PAL_CYCLE_TIMEOUT,Standard,Warning,0,"PALLETIZER CYCLE TIME EXCEEDED"`,
          },
        ],
      },
      cross_vendor: {
        notes:
          'Mixed CODESYS / TwinSAFE file demonstrating exclusion of SF_EStop POU while translating standard logic.',
        artifacts: [
          {
            fileName: 'Cell4_CODESYS_Mixed.st',
            role: 'logic',
            content: `FUNCTION_BLOCK FB_Safety_Zone4
(* TwinSAFE / PLCopen Safety FB - excluded by Safety Guard *)
VAR
    fbEStop : SF_EmergencyStop;
END_VAR
fbEStop(Activate := TRUE, S_EStopIn := bChA AND bChB, S_EStopOut => Safety_EStop_OK);
END_FUNCTION_BLOCK

PROGRAM PRG_Standard_Cell4
(* Standard logic reading Safety_EStop_OK status bit *)
IF NOT Safety_EStop_OK THEN
    CELL4_INFEED_RUN := FALSE;
    PAL_ROBOT_START := FALSE;
ELSIF CELL4_AUTO_MODE AND CELL4_CYCLE_START THEN
    CELL4_INFEED_RUN := TRUE;
END_IF;
END_PROGRAM`,
          },
        ],
      },
      troubleshooter: {
        notes:
          'Line stop diagnostics combining alarm CSV + mixed safety/standard logic.',
        artifacts: [
          {
            fileName: 'Cell4_Stop_Historian.csv',
            role: 'alarm_csv',
            content: `Timestamp,TagName,Value,Message
2026-12-17T11:05:12Z,Safety_EStop_OK,0,Safety status bit dropped to 0
2026-12-17T11:05:12Z,CELL4_INFEED_RUN,0,Infeed stopped on safety drop
2026-12-17T11:05:45Z,Safety_EStop_OK,1,Safety relay reset complete
2026-12-17T11:05:46Z,PAL_ROBOT_START,1,Robot start remained latched without new cycle start`,
          },
          {
            fileName: 'Cell4_Standard_Control.st',
            role: 'logic',
            content: `PROGRAM PRG_Safety_Wrapper
(* Class="Safety" GuardLogix SF_EStop reference *)
SF_EStop_Cell4(Activate := TRUE, S_EStopOut => Safety_EStop_OK);
END_PROGRAM

PROGRAM PRG_Standard_Palletizer
IF NOT Safety_EStop_OK THEN
    CELL4_INFEED_RUN := FALSE;
    CELL4_FAULT_CODE := 901;
ELSIF CELL4_AUTO_MODE AND CELL4_PALLET_PRESENT THEN
    CELL4_INFEED_RUN := TRUE;
    PAL_ROBOT_START := TRUE; // Never cleared when CELL4_AUTO_MODE drops
END_IF;
END_PROGRAM`,
          },
        ],
      },
      sop_fds: {
        notes:
          'Mixed safety & standard palletizer cell logic for FDS & scenario test plan generation.',
        artifacts: [
          {
            fileName: 'Cell4_FDS_Source.st',
            role: 'logic',
            content: `PROGRAM PRG_Safety_Zone4
(* TwinSAFE F_ESTOP block - excluded from AI generation *)
F_ESTOP_1(S_EStopOut => Safety_EStop_OK);
END_PROGRAM

PROGRAM PRG_Standard_Cell4_Seq
// Standard sequence reading Safety_EStop_OK
IF NOT Safety_EStop_OK THEN
    CELL4_INFEED_RUN := FALSE;
    PAL_ROBOT_START := FALSE;
ELSIF CELL4_AUTO_MODE AND CELL4_PALLET_PRESENT THEN
    CELL4_INFEED_RUN := TRUE;
    PAL_ROBOT_START := TRUE;
ELSE
    CELL4_INFEED_RUN := FALSE;
    PAL_ROBOT_START := FALSE;
END_IF;
END_PROGRAM`,
          },
        ],
      },
    },
  },
];

/**
 * Generates a realistic synthetic HMI/Ladder PNG screenshot locally in the browser
 * so users can test multimodal screenshot review without needing an external file.
 */
export function createSampleScreenImage(kind: 'hmi' | 'ladder'): UploadedImage {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    if (kind === 'hmi') {
      ctx.fillStyle = '#081b33';
      ctx.fillRect(0, 0, 960, 540);

      ctx.fillStyle = '#d91e18';
      ctx.fillRect(16, 16, 928, 52);
      ctx.fillStyle = '#ffff00';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(
        'CRITICAL: PUMP 1 STARTED  |  HIGH: CASE COUNTED  |  10.42.18.105 OFFLINE',
        28,
        48
      );

      ctx.fillStyle = '#00ffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('RIVERSIDE LIFT STATION #4 - WET WELL OVERVIEW', 24, 108);

      const grad = ctx.createLinearGradient(80, 150, 260, 440);
      grad.addColorStop(0, '#00e5ff');
      grad.addColorStop(1, '#0044ff');
      ctx.fillStyle = grad;
      ctx.fillRect(80, 170, 200, 280);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(80, 170, 200, 280);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px monospace';
      ctx.fillText('LVL: 9.42 FT', 110, 320);

      ctx.fillStyle = '#00ff00';
      ctx.fillRect(360, 180, 220, 110);
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('PUMP 1: RUNNING', 385, 225);
      ctx.fillText('SPEED: 85.000%', 385, 255);

      ctx.fillStyle = '#ff0000';
      ctx.fillRect(630, 180, 220, 110);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('PUMP 2: STOPPED', 655, 225);
      ctx.fillText('FAULT: NONE', 655, 255);

      ctx.fillStyle = '#ff00ff';
      ctx.fillRect(360, 340, 140, 50);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('BYPASS INTERLOCK', 368, 370);

      ctx.fillStyle = '#ffa500';
      ctx.fillRect(520, 340, 140, 50);
      ctx.fillStyle = '#000000';
      ctx.fillText('RESET ALL', 550, 370);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px monospace';
      ctx.fillText(
        'Sample Legacy HMI Screen (for ISA-101 Rationalization Demo)',
        24,
        515
      );
    } else {
      ctx.fillStyle = '#11161f';
      ctx.fillRect(0, 0, 960, 540);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(
        'MainRoutine - Ladder Diagram (Riverside Lift Station #4)',
        24,
        38
      );

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(48, 70);
      ctx.lineTo(48, 490);
      ctx.moveTo(900, 70);
      ctx.lineTo(900, 490);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('Rung 0', 14, 125);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(48, 120);
      ctx.lineTo(900, 120);
      ctx.stroke();

      const drawContact = (
        x: number,
        y: number,
        label: string,
        nc = false
      ) => {
        ctx.fillStyle = '#11161f';
        ctx.fillRect(x - 22, y - 16, 44, 32);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 16, y - 14);
        ctx.lineTo(x - 16, y + 14);
        ctx.moveTo(x + 16, y - 14);
        ctx.lineTo(x + 16, y + 14);
        if (nc) {
          ctx.moveTo(x - 12, y + 12);
          ctx.lineTo(x + 12, y - 12);
        }
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '12px monospace';
        ctx.fillText(label, x - 48, y - 24);
      };

      const drawCoil = (
        x: number,
        y: number,
        label: string,
        type = 'OTE'
      ) => {
        ctx.fillStyle = '#11161f';
        ctx.fillRect(x - 22, y - 16, 44, 32);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(type === 'OTE' ? '' : type, x - 4, y + 4);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '12px monospace';
        ctx.fillText(label, x - 52, y - 24);
      };

      drawContact(180, 120, 'RLS4_ESTOP_OK', false);
      drawContact(360, 120, 'RLS4_HIGH_LVL', false);
      drawContact(540, 120, 'RLS4_DRY_CUTOFF', true);
      drawCoil(810, 120, 'RLS4_PUMP1_CMD', 'OTL');

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('Rung 1', 14, 265);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(48, 260);
      ctx.lineTo(900, 260);
      ctx.stroke();

      drawContact(210, 260, 'RLS4_MAINT_BYPASS', false);
      drawCoil(810, 260, 'RLS4_PUMP1_CMD', 'OTE');

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('Rung 2', 14, 405);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(48, 400);
      ctx.lineTo(900, 400);
      ctx.stroke();

      drawContact(210, 400, 'RLS4_LOW_LVL', false);
      drawCoil(810, 400, 'RLS4_PUMP1_CMD', 'OTU');

      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px monospace';
      ctx.fillText(
        'Sample Ladder Logic Screenshot (Duplicate Coil + Bypass Hazard)',
        24,
        515
      );
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  const base64Data = dataUrl.split(',')[1] || '';

  return {
    id: `sample_img_${kind}_${Date.now()}`,
    name: kind === 'hmi' ? 'sample_hmi_screen.png' : 'sample_ladder_rung.png',
    mimeType: 'image/png',
    base64Data,
    previewUrl: dataUrl,
    width: 960,
    height: 540,
  };
}
