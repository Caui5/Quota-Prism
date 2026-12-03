using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class QuotaReader
{
    private const uint CreateNoWindow = 0x08000000;
    private const uint ExtendedStartupInfoPresent = 0x00080000;
    private const uint StartfUseShowWindow = 0x00000001;
    private const uint StartfUseStdHandles = 0x00000100;
    private const uint LimitActiveProcess = 0x00000008;
    private const uint LimitKillOnJobClose = 0x00002000;
    private const uint DuplicateSameAccess = 0x00000002;
    private const uint Infinite = 0xffffffff;
    private const int ExtendedLimitInformation = 9;
    private const int LauncherError = 125;
    private static readonly IntPtr InvalidHandle = new IntPtr(-1);
    private static readonly IntPtr InheritedHandlesAttribute = new IntPtr(0x00020002);
    private static readonly IntPtr JobListAttribute = new IntPtr(0x0002000d);

    public static int Main(string[] args)
    {
        try
        {
            if (args.Length == 0 || !Path.IsPathRooted(args[0]) || !File.Exists(args[0]))
            {
                Console.Error.WriteLine("quota-reader: CLI not found");
                return LauncherError;
            }

            return Run(args);
        }
        catch (Win32Exception error)
        {
            Console.Error.WriteLine("quota-reader: {0} failed (Win32 {1})", error.Message, error.NativeErrorCode);
        }
        catch (Exception)
        {
            Console.Error.WriteLine("quota-reader: launcher could not start");
        }
        return LauncherError;
    }

    private static int Run(string[] args)
    {
        IntPtr job = IntPtr.Zero;
        IntPtr attributes = IntPtr.Zero;
        IntPtr handleList = IntPtr.Zero;
        bool attributesInitialized = false;
        var process = new ProcessInformation();
        var handles = new IntPtr[3];

        try
        {
            job = CreateJobObject(IntPtr.Zero, null);
            Require(job != IntPtr.Zero, "job creation");
            var limits = new JobExtendedLimitInformation();
            // A read-only quota query needs one process. Session hooks and
            // updater helpers must not open their own terminals during a poll.
            limits.Basic.LimitFlags = LimitActiveProcess | LimitKillOnJobClose;
            limits.Basic.ActiveProcessLimit = 1;
            Require(SetInformationJobObject(job, ExtendedLimitInformation, ref limits,
                (uint)Marshal.SizeOf(typeof(JobExtendedLimitInformation))), "job limits");

            handles[0] = CopyStandardHandle(-10);
            handles[1] = CopyStandardHandle(-11);
            handles[2] = CopyStandardHandle(-12);
            int handleBytes = IntPtr.Size * handles.Length;
            handleList = Marshal.AllocHGlobal(handleBytes + IntPtr.Size);
            Marshal.Copy(handles, 0, handleList, handles.Length);
            IntPtr jobList = IntPtr.Add(handleList, handleBytes);
            Marshal.WriteIntPtr(jobList, job);

            IntPtr attributeBytes = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref attributeBytes);
            Require(attributeBytes != IntPtr.Zero, "startup attribute sizing");
            attributes = Marshal.AllocHGlobal(attributeBytes);
            Require(InitializeProcThreadAttributeList(attributes, 2, 0, ref attributeBytes),
                "startup attributes");
            attributesInitialized = true;
            Require(UpdateProcThreadAttribute(attributes, 0, InheritedHandlesAttribute,
                handleList, new IntPtr(handleBytes), IntPtr.Zero, IntPtr.Zero), "standard handle inheritance");
            // Assign the job as part of creation, before any CLI code can run.
            Require(UpdateProcThreadAttribute(attributes, 0, JobListAttribute,
                jobList, new IntPtr(IntPtr.Size), IntPtr.Zero, IntPtr.Zero), "CLI process assignment");

            var startup = new StartupInfoEx();
            startup.Info.Size = (uint)Marshal.SizeOf(typeof(StartupInfoEx));
            startup.Info.Flags = StartfUseShowWindow | StartfUseStdHandles;
            startup.Info.ShowWindow = 0; // SW_HIDE
            startup.Info.StandardInput = handles[0];
            startup.Info.StandardOutput = handles[1];
            startup.Info.StandardError = handles[2];
            startup.Attributes = attributes;

            Require(CreateProcess(args[0], BuildCommandLine(args), IntPtr.Zero, IntPtr.Zero,
                true, CreateNoWindow | ExtendedStartupInfoPresent,
                IntPtr.Zero, null, ref startup, out process), "CLI process creation");
            Require(WaitForSingleObject(process.Process, Infinite) == 0, "CLI process wait");
            uint exitCode;
            Require(GetExitCodeProcess(process.Process, out exitCode), "CLI exit code");
            return unchecked((int)exitCode);
        }
        finally
        {
            Close(job);
            Close(process.Thread);
            Close(process.Process);
            if (attributesInitialized)
                DeleteProcThreadAttributeList(attributes);
            Marshal.FreeHGlobal(attributes);
            Marshal.FreeHGlobal(handleList);
            foreach (IntPtr handle in handles)
                Close(handle);
        }
    }

    private static IntPtr CopyStandardHandle(int id)
    {
        IntPtr source = GetStdHandle(id);
        Require(source != IntPtr.Zero && source != InvalidHandle, "standard handles");
        IntPtr current = GetCurrentProcess();
        IntPtr copy;
        Require(DuplicateHandle(current, source, current, out copy, 0, true, DuplicateSameAccess),
            "standard handle duplication");
        return copy;
    }

    private static void Require(bool success, string operation)
    {
        if (!success)
            throw new Win32Exception(Marshal.GetLastWin32Error(), operation);
    }

    private static void Close(IntPtr handle)
    {
        if (handle != IntPtr.Zero && handle != InvalidHandle)
            CloseHandle(handle);
    }

    private static StringBuilder BuildCommandLine(string[] args)
    {
        // Apply Windows argv escaping, including backslashes before quotes
        // and at the end of an argument. No command shell is involved.
        var line = new StringBuilder();
        foreach (string arg in args)
        {
            if (line.Length != 0)
                line.Append(' ');
            line.Append('"');
            int slashes = 0;
            foreach (char ch in arg)
            {
                if (ch == '\\')
                {
                    slashes++;
                    continue;
                }
                line.Append('\\', ch == '"' ? slashes * 2 + 1 : slashes);
                line.Append(ch);
                slashes = 0;
            }
            line.Append('\\', slashes * 2).Append('"');
        }
        return line;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JobBasicLimitInformation
    {
        internal long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        internal uint LimitFlags;
        internal UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        internal uint ActiveProcessLimit;
        internal UIntPtr Affinity;
        internal uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounters
    {
        internal ulong ReadOperations, WriteOperations, OtherOperations;
        internal ulong ReadBytes, WriteBytes, OtherBytes;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JobExtendedLimitInformation
    {
        internal JobBasicLimitInformation Basic;
        internal IoCounters Io;
        internal UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfo
    {
        internal uint Size;
        internal IntPtr Reserved, Desktop, Title;
        internal uint X, Y, XSize, YSize, XCountChars, YCountChars, FillAttribute, Flags;
        internal ushort ShowWindow, ReservedSize;
        internal IntPtr ReservedData, StandardInput, StandardOutput, StandardError;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfoEx
    {
        internal StartupInfo Info;
        internal IntPtr Attributes;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInformation
    {
        internal IntPtr Process, Thread;
        internal uint ProcessId, ThreadId;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr job, int information,
        ref JobExtendedLimitInformation limits, uint size);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GetStdHandle(int id);

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool DuplicateHandle(IntPtr sourceProcess, IntPtr source,
        IntPtr targetProcess, out IntPtr target, uint access, bool inherits, uint options);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool InitializeProcThreadAttributeList(IntPtr list, int count,
        int flags, ref IntPtr size);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute,
        IntPtr value, IntPtr size, IntPtr previousValue, IntPtr returnSize);

    [DllImport("kernel32.dll")]
    private static extern void DeleteProcThreadAttributeList(IntPtr list);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CreateProcess(string application, StringBuilder commandLine,
        IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint flags,
        IntPtr environment, string currentDirectory, ref StartupInfoEx startup, out ProcessInformation process);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint WaitForSingleObject(IntPtr handle, uint timeout);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetExitCodeProcess(IntPtr process, out uint exitCode);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
}
